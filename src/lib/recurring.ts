// No "server-only" import: the background job in instrumentation loads this.
import { and, asc, eq, inArray, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, categories, goals, households, recurring, transactions, users, type Household, type Recurring } from "@/db/schema";
import { daysBetween, nextOccurrence, todayIn } from "./dates";
import { getRate, resolveBaseAmount } from "./fx";
import { convertAmount, divideRates, sumAmounts } from "./money";

export function recurringVisibleTo(userId: string) {
  return or(eq(recurring.ownerId, userId), eq(recurring.visibility, "household"))!;
}

const billTo = alias(accounts, "bill_to");

export type Bill = Recurring & {
  ownerName: string;
  accountName: string;
  toAccountName: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  /** Days until it's due; negative when overdue. */
  dueIn: number;
  /** What it costs (or brings in) per month on average, in the base currency, or null without a rate. */
  monthlyBase: string | null;
};

/** Bills you can see, soonest first. Other people's private accounts are named "Private account". */
export async function getBills(householdId: string, userId: string, today: string, base: string): Promise<Bill[]> {
  const masked = (t: typeof accounts | typeof billTo) =>
    sql<string>`case when ${t.ownerId} = ${userId} or ${t.visibility} = 'household' then ${t.name} else 'Private account' end`;
  const rows = await db
    .select({
      r: recurring,
      ownerName: users.name,
      accountName: masked(accounts),
      toAccountName: sql<string | null>`case when ${billTo.id} is null then null else ${masked(billTo)} end`,
      categoryName: categories.name,
      categoryColor: categories.color,
    })
    .from(recurring)
    .innerJoin(users, eq(users.id, recurring.ownerId))
    .innerJoin(accounts, eq(accounts.id, recurring.accountId))
    .leftJoin(billTo, eq(billTo.id, recurring.toAccountId))
    .leftJoin(categories, eq(categories.id, recurring.categoryId))
    .where(and(eq(recurring.householdId, householdId), recurringVisibleTo(userId)))
    .orderBy(asc(recurring.nextDate));
  const currencies = [...new Set(rows.map((x) => x.r.currency).filter((c) => c !== base))];
  const rates = new Map(await Promise.all(currencies.map(async (c) => [c, (await getRate(householdId, c, base, today))?.rate] as const)));
  return rows.map(({ r, ...rest }) => {
    const perYear = r.frequency === "weekly" ? 52 / r.every : r.frequency === "monthly" ? 12 / r.every : 1 / r.every;
    const rate = r.currency === base ? "1" : rates.get(r.currency);
    const monthly = rate ? convertAmount((Number(r.amount) * (perYear / 12)).toFixed(2), rate) : null;
    return { ...r, ...rest, dueIn: daysBetween(today, r.nextDate), monthlyBase: monthly };
  });
}

/** Average monthly total of active bills of one type, in the base currency. */
export function monthlyTotal(bills: Bill[], type: "expense" | "income" | "transfer") {
  return sumAmounts(bills.filter((b) => b.active && b.type === type && b.monthlyBase).map((b) => b.monthlyBase!));
}

/**
 * Adds the entry for a bill's current due date and moves the bill on to its
 * next date. Returns the new entry's id, or null if someone else already
 * added it, the bill has ended, or its account can't take entries any more.
 */
export async function addRecurringEntry(r: Recurring, household: Pick<Household, "id" | "baseCurrency">): Promise<string | null> {
  const date = r.nextDate;
  const accountIds = [r.accountId, ...(r.toAccountId ? [r.toAccountId] : [])];
  const found = await db.select().from(accounts).where(inArray(accounts.id, accountIds));
  const from = found.find((a) => a.id === r.accountId);
  const to = r.toAccountId ? found.find((a) => a.id === r.toAccountId) : null;
  if (!from || from.archived || (r.toAccountId && (!to || to.archived))) return null;

  const transfer = r.type === "transfer" && to;
  const base = household.baseCurrency;
  // Transfers are in the sending account's currency; other entries in the bill's.
  const currency = transfer ? from.currency : r.currency;
  let toAmount: string | null = null;
  let baseAmount = r.amount;
  let fxRate: string | null = null;
  if (transfer) {
    if (to.currency === from.currency) toAmount = r.amount;
    else {
      const [fromRate, toRate] = await Promise.all([
        getRate(household.id, from.currency, base, date),
        getRate(household.id, to.currency, base, date),
      ]);
      if (!fromRate || !toRate) return null;
      toAmount = convertAmount(r.amount, divideRates(fromRate.rate, toRate.rate));
    }
  }
  if (currency !== base) {
    if (transfer && to.currency === base) baseAmount = toAmount!;
    else {
      const converted = await resolveBaseAmount({ householdId: household.id, base, currency, amount: r.amount, date });
      if (!converted.ok) return null;
      ({ baseAmount, fxRate } = converted);
    }
  }

  // The pot it goes into, unless that was archived since.
  const [pot] =
    transfer && r.goalId ? await db.select().from(goals).where(and(eq(goals.id, r.goalId), eq(goals.archived, false))).limit(1) : [];
  const goalId = transfer && pot && (pot.accountId === to.id || pot.accountId === from.id) ? pot.id : null;

  const next = nextOccurrence(date, r.frequency, r.every, r.anchorDay);
  const shared =
    (transfer ? from.visibility === "household" && to.visibility === "household" : from.visibility === "household") ||
    r.visibility === "household";

  return db.transaction(async (tx) => {
    // Only one caller may move the bill on from this date.
    const moved = await tx
      .update(recurring)
      .set({ nextDate: next, active: !r.endDate || next <= r.endDate })
      .where(and(eq(recurring.id, r.id), eq(recurring.nextDate, date), eq(recurring.active, true)))
      .returning({ id: recurring.id });
    if (!moved.length) return null;
    const [entry] = await tx
      .insert(transactions)
      .values({
        householdId: household.id,
        type: r.type,
        amount: r.amount,
        currency,
        baseAmount,
        fxRate,
        occurredOn: date,
        accountId: from.id,
        toAccountId: transfer ? to.id : null,
        toAmount,
        goalId,
        categoryId: transfer ? null : r.categoryId,
        merchant: transfer ? null : (r.merchant ?? r.name),
        note: transfer ? r.name : null,
        visibility: shared ? "household" : "private",
        recurringId: r.id,
        paidBy: r.ownerId,
        createdBy: r.ownerId,
      })
      .returning({ id: transactions.id });
    return entry.id;
  });
}

/** Moves a bill on to its next date without adding an entry. */
export async function skipRecurring(r: Recurring) {
  const next = nextOccurrence(r.nextDate, r.frequency, r.every, r.anchorDay);
  await db
    .update(recurring)
    .set({ nextDate: next, active: !r.endDate || next <= r.endDate })
    .where(and(eq(recurring.id, r.id), eq(recurring.nextDate, r.nextDate)));
}

// At most this many missed dates are caught up at once, e.g. after the
// server was off for a while.
const MAX_CATCH_UP = 12;

/** Adds entries for every automatic bill that's due today or earlier. */
export async function runDueRecurring() {
  const rows = await db
    .select({ r: recurring, household: households })
    .from(recurring)
    .innerJoin(households, eq(households.id, recurring.householdId))
    .where(and(eq(recurring.active, true), eq(recurring.autoAdd, true), lte(recurring.nextDate, new Date(Date.now() + 86_400_000).toISOString().slice(0, 10))))
    .orderBy(asc(recurring.nextDate));
  let added = 0;
  for (const { r, household } of rows) {
    const today = todayIn(household.timezone);
    let bill: Recurring | undefined = r;
    for (let i = 0; bill && bill.active && bill.nextDate <= today && i < MAX_CATCH_UP; i++) {
      const id = await addRecurringEntry(bill, household);
      if (!id) break;
      added++;
      [bill] = await db.select().from(recurring).where(eq(recurring.id, r.id)).limit(1);
    }
  }
  if (added) console.log(`[recurring] added ${added} entr${added === 1 ? "y" : "ies"}`);
}

let started = false;

export function startRecurringWorker() {
  if (started) return;
  started = true;
  const tick = () =>
    runDueRecurring()
      .catch((err) => console.error("[recurring] couldn't add due bills:", err))
      .finally(() => setTimeout(tick, 60 * 60 * 1000));
  setTimeout(tick, 15_000);
}
