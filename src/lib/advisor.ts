import "server-only";
import { and, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, categories, recurring, transactions, type Household, type User } from "@/db/schema";
import {
  checkAffordability,
  nextPayday,
  priorities,
  summarise,
  type AdvisorDebt,
  type AdvisorInputs,
  type HistoryMonth,
  type Observed,
} from "./advisor-math";
import { addDays, daysBetween, dueDateIn, nextOccurrence, shiftMonth } from "./dates";
import { getDebts, type DebtStatus } from "./debts";
import { isSavingsType } from "./defaults";
import { getRate } from "./fx";
import { getGoals } from "./goals";
import { getAccountsWithBalances, getCategories, transactionVisibleTo, type AccountWithBalance } from "./queries";
import { getBills, type Bill } from "./recurring";

const EVERYDAY_TYPES = new Set(["bank", "cash", "ewallet"]);
const HISTORY_MONTHS = 6;
const OBSERVED_DAYS = 90;

type Ctx = { user: User; household: Household; today: string };

/** Data the caller may already have loaded, so Home doesn't fetch it twice. */
export type Preloaded = { accounts?: AccountWithBalance[]; bills?: Bill[]; debts?: DebtStatus[] };

/** Converts to the base currency at today's rate, remembering each rate. */
function converter(householdId: string, base: string, today: string) {
  const rates = new Map<string, Promise<number | null>>();
  return async (amount: number, currency: string): Promise<number | null> => {
    if (currency === base) return amount;
    if (!rates.has(currency)) rates.set(currency, getRate(householdId, currency, base, today).then((r) => (r ? Number(r.rate) : null)));
    const rate = await rates.get(currency)!;
    return rate === null ? null : amount * rate;
  };
}

/**
 * Income and spending since six months before this one, per day, split by
 * category and by whether the entry came from a repeating bill.
 */
async function getEntries(householdId: string, userId: string, since: string, today: string) {
  return db
    .select({
      day: transactions.occurredOn,
      type: transactions.type,
      categoryId: transactions.categoryId,
      essential: categories.essential,
      fromBill: sql<boolean>`${transactions.recurringId} is not null`,
      frequency: recurring.frequency,
      total: sql<string>`sum(${transactions.baseAmount})`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(recurring, eq(recurring.id, transactions.recurringId))
    .where(
      and(
        eq(transactions.householdId, householdId),
        transactionVisibleTo(userId),
        inArray(transactions.type, ["income", "expense"]),
        gte(transactions.occurredOn, since),
        lte(transactions.occurredOn, today),
      ),
    )
    .groupBy(
      transactions.occurredOn,
      transactions.type,
      transactions.categoryId,
      categories.essential,
      sql`${transactions.recurringId} is not null`,
      recurring.frequency,
    );
}

async function firstEntryDate(householdId: string, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ first: sql<string | null>`min(${transactions.occurredOn})` })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(and(eq(transactions.householdId, householdId), transactionVisibleTo(userId)));
  return row?.first ?? null;
}

/** Expenses with no category in the last 30 days that this person can see. */
export async function countUncategorised(householdId: string, userId: string, today: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        eq(transactions.householdId, householdId),
        transactionVisibleTo(userId),
        eq(transactions.type, "expense"),
        isNull(transactions.categoryId),
        gte(transactions.occurredOn, addDays(today, -29)),
        lte(transactions.occurredOn, today),
      ),
    );
  return row?.n ?? 0;
}

/** Everything the advice needs, from what this person can see. */
export async function getAdvisorInputs({ user, household, today }: Ctx, pre: Preloaded = {}): Promise<AdvisorInputs> {
  const base = household.baseCurrency;
  const month = today.slice(0, 7);
  const since = `${shiftMonth(month, -HISTORY_MONTHS)}-01`;
  const [accountRows, bills, debts, entries, first, cats, goals] = await Promise.all([
    pre.accounts ?? getAccountsWithBalances(household.id, user.id),
    pre.bills ?? getBills(household.id, user.id, today, base),
    pre.debts ?? getDebts(household.id, user.id, today),
    getEntries(household.id, user.id, since, today),
    firstEntryDate(household.id, user.id),
    getCategories(household.id),
    getGoals(household.id, user.id, today),
  ]);
  const toBase = converter(household.id, base, today);
  const accountsById = new Map(accountRows.map((a) => [a.id, a]));
  const essentialIds = new Set(cats.filter((c) => c.essential).map((c) => c.id));
  const activeBills = bills.filter((b) => b.active);

  // ---- Payday: the setting, else the day the biggest repeating income arrives.
  const salary = activeBills
    .filter((b) => b.type === "income" && b.frequency === "monthly" && b.monthlyBase)
    .sort((a, b) => Number(b.monthlyBase) - Number(a.monthlyBase))[0];
  const paydayDay = household.payday ?? salary?.anchorDay ?? 31;
  const payday: AdvisorInputs["payday"] = {
    day: paydayDay,
    next: nextPayday(today, paydayDay),
    source: household.payday ? "setting" : salary ? "salary" : "month_end",
  };

  // ---- History: full months since entries began. The month entries began
  // only counts if they began in its first few days.
  const history: HistoryMonth[] = [];
  if (first) {
    const firstMonth = first.slice(0, 7);
    for (let i = HISTORY_MONTHS; i >= 1; i--) {
      const m = shiftMonth(month, -i);
      if (m < firstMonth || (m === firstMonth && Number(first.slice(8, 10)) > 5)) continue;
      history.push({ month: m, income: 0, spending: 0, essentialVariable: 0, byCategory: {} });
    }
  }
  const observedStart = first ? (first > addDays(today, -(OBSERVED_DAYS - 1)) ? first : addDays(today, -(OBSERVED_DAYS - 1))) : today;
  const observed: Observed = {
    days: first ? daysBetween(observedStart, today) + 1 : 0,
    income: 0,
    variable: 0,
    essentialVariable: 0,
    byCategory: {},
  };
  for (const e of entries) {
    const amount = Number(e.total);
    const h = history.find((m) => e.day.startsWith(m.month));
    const inObserved = e.day >= observedStart;
    const key = e.categoryId ?? "";
    if (e.type === "income") {
      if (h) h.income += amount;
      if (inObserved) observed.income += amount;
      continue;
    }
    const essential = !!e.categoryId && essentialIds.has(e.categoryId);
    if (h && e.frequency !== "yearly") {
      h.spending += amount;
      h.byCategory[key] = (h.byCategory[key] ?? 0) + amount;
      if (!e.fromBill && essential) h.essentialVariable += amount;
    }
    if (inObserved && !e.fromBill) {
      observed.variable += amount;
      observed.byCategory[key] = (observed.byCategory[key] ?? 0) + amount;
      if (essential) observed.essentialVariable += amount;
    }
  }

  // ---- Repeating bills, per month.
  const perMonth = (b: Bill) => Number(b.monthlyBase ?? 0);
  const expenseBills = activeBills.filter((b) => b.type === "expense");
  const sum = (list: Bill[]) => list.reduce((a, b) => a + perMonth(b), 0);
  const fixedByCategory: Record<string, number> = {};
  for (const b of expenseBills) fixedByCategory[b.categoryId ?? ""] = (fixedByCategory[b.categoryId ?? ""] ?? 0) + perMonth(b);
  const isSavingsAccount = (id: string | null) => {
    const a = id ? accountsById.get(id) : undefined;
    return !!a && isSavingsType(a.type);
  };
  const billsInfo: AdvisorInputs["bills"] = {
    income: sum(activeBills.filter((b) => b.type === "income")),
    fixed: sum(expenseBills),
    // A bill with no category (rent, often) counts as essential.
    fixedEssential: sum(expenseBills.filter((b) => !b.categoryId || essentialIds.has(b.categoryId))),
    yearly: sum(expenseBills.filter((b) => b.frequency === "yearly")),
    saving: sum(activeBills.filter((b) => b.type === "transfer" && isSavingsAccount(b.toAccountId) && !isSavingsAccount(b.accountId))),
    fixedByCategory,
  };

  // ---- Debts. Payments set up as repeating transfers are reminded through the bill.
  const billFor = new Map(activeBills.filter((b) => b.type === "transfer" && b.toAccountId).map((b) => [b.toAccountId!, b]));
  const advisorDebts: AdvisorDebt[] = [];
  for (const d of debts) {
    const owed = await toBase(Number(d.owed), d.currency);
    if (owed === null) continue;
    const ratio = Number(d.owed) > 0 ? owed / Number(d.owed) : 1;
    const bill = billFor.get(d.id);
    const payment = d.minimum ? Number(d.minimum) * ratio : bill ? perMonth(bill) : 0;
    const now = d.months.at(-1);
    const pastDue = !!d.dueDay && dueDateIn(month, d.dueDay) < today;
    const overdue =
      !bill && pastDue && owed > 0 && now?.status === "unpaid" && d.minimum
        ? Math.max(0, (Number(d.minimum) - Number(now.paid)) * ratio)
        : 0;
    advisorDebts.push({
      id: d.id,
      name: d.name,
      type: d.type as "loan" | "credit_card",
      owed,
      payment,
      interestRate: d.interestRate ? Number(d.interestRate) : null,
      overdue,
    });
  }

  // ---- Balances.
  let everyday = 0;
  let savings = 0;
  for (const a of accountRows) {
    if (a.archived || !(EVERYDAY_TYPES.has(a.type) || a.type === "savings")) continue;
    const v = await toBase(Number(a.balance), a.currency);
    if (v === null) continue;
    if (a.type === "savings") savings += v;
    else everyday += v;
  }
  // Money in a pot that pays a credit card is already spent, so it isn't free
  // to use for anything else.
  for (const g of goals) {
    const a = g.card ? accountsById.get(g.accountId) : undefined;
    if (!a || a.archived) continue;
    const held = Math.max(0, (await toBase(Number(g.saved), g.currency)) ?? 0);
    if (a.type === "savings") savings -= held;
    else if (EVERYDAY_TYPES.has(a.type)) everyday -= held;
  }

  // ---- Due before payday: bills and transfers paid from everyday money, and
  // debt payments not set up as a bill.
  const dueBeforePayday: AdvisorInputs["dueBeforePayday"] = [];
  const isEveryday = (id: string | null) => {
    const a = id ? accountsById.get(id) : undefined;
    return !!a && EVERYDAY_TYPES.has(a.type);
  };
  for (const b of activeBills) {
    if (!isEveryday(b.accountId)) continue;
    if (b.type === "income" || (b.type === "transfer" && isEveryday(b.toAccountId))) continue;
    const amount = await toBase(Number(b.amount), b.currency);
    if (amount === null) continue;
    for (let date = b.nextDate, n = 0; date < payday.next && (!b.endDate || date <= b.endDate) && n < 10; n++) {
      dueBeforePayday.push({ name: b.name, date, amount });
      date = nextOccurrence(date, b.frequency, b.every, b.anchorDay);
    }
  }
  // This month's payments still unpaid after their due date are owed now.
  for (const d of advisorDebts) if (d.overdue > 0) dueBeforePayday.push({ name: `${d.name} (overdue)`, date: today, amount: d.overdue });
  for (const d of debts) {
    if (billFor.has(d.id) || !d.due || d.due.paid || !d.minimum || d.due.date >= payday.next) continue;
    const left = await toBase(Math.max(0, Number(d.minimum) - Number(d.due.paidSoFar)), d.currency);
    if (left) dueBeforePayday.push({ name: d.name, date: d.due.date, amount: left });
  }
  dueBeforePayday.sort((a, b) => a.date.localeCompare(b.date));

  // ---- Goals.
  const fundGoals = goals.filter((g) => g.isEmergencyFund);
  let emergencyFund: AdvisorInputs["emergencyFund"] = null;
  if (fundGoals.length) {
    let saved = 0;
    for (const g of fundGoals) saved += (await toBase(Number(g.saved), g.currency)) ?? 0;
    emergencyFund = { saved, name: fundGoals.map((g) => g.name).join(" + ") };
  }
  const goalsBehind = goals
    .filter((g) => !g.isEmergencyFund && g.projection.status === "behind" && g.projection.neededPerMonth)
    .map((g) => ({ id: g.id, name: g.name, currency: g.currency, neededPerMonth: g.projection.neededPerMonth!, pace: g.pace }));

  // ---- Your own bills you mark paid by hand that are overdue.
  const overdueBills: AdvisorInputs["overdueBills"] = [];
  for (const b of activeBills) {
    if (b.autoAdd || b.type === "income" || b.ownerId !== user.id || b.dueIn >= 0) continue;
    const amount = await toBase(Number(b.amount), b.currency);
    if (amount !== null) overdueBills.push({ id: b.id, name: b.name, amount, days: -b.dueIn });
  }

  return {
    today,
    payday,
    emergencyMonths: household.emergencyMonths,
    history,
    observed,
    bills: billsInfo,
    debts: advisorDebts,
    everyday,
    savings: user.hideSavings ? null : savings,
    dueBeforePayday,
    emergencyFund,
    goalsBehind,
    overdueBills,
    categories: cats.filter((c) => c.kind === "expense").map((c) => ({ id: c.id, name: c.name, essential: c.essential })),
  };
}

/** The typical month and the priority list. */
export async function getAdvice(ctx: Ctx, pre: Preloaded = {}) {
  const inputs = await getAdvisorInputs(ctx, pre);
  const snapshot = summarise(inputs);
  return { inputs, snapshot, priorities: priorities(snapshot, inputs) };
}

export async function getAffordability(ctx: Ctx, price: number, byDate: string | null) {
  const advice = await getAdvice(ctx);
  return { ...advice, result: checkAffordability(advice.snapshot, price, byDate) };
}
