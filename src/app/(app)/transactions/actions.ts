"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { categories, goals, transactions, users } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { isValidDate } from "@/lib/dates";
import { echoValues } from "@/lib/form-values";
import { getRate, resolveBaseAmount } from "@/lib/fx";
import { goalVisibleTo } from "@/lib/goals";
import { convertAmount, divideRates, parseAmount } from "@/lib/money";
import { canEditTransaction, getTransactionFor, getVisibleAccount, isUuid } from "@/lib/queries";
import { getVisibleTrip } from "@/lib/trips";

type Values = Omit<typeof transactions.$inferInsert, "householdId" | "createdBy" | "id">;
type Parsed = { ok: false; state: FormState } | { ok: true; values: Values };
type Existing = { accountId: string; toAccountId: string | null; paidBy: string; goalId: string | null; tripId: string | null };

async function parseTransactionForm({ user, household }: CurrentUser, formData: FormData, existing?: Existing): Promise<Parsed> {
  const fieldErrors: Record<string, string> = {};
  const fail = (): Parsed => ({
    ok: false,
    state: { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) },
  });
  const base = household.baseCurrency;
  const type = formData.get("type");
  if (type !== "expense" && type !== "income" && type !== "transfer") fieldErrors.type = "Choose expense, income or transfer.";

  const amount = parseAmount(String(formData.get("amount") ?? ""));
  if (!amount.ok) fieldErrors.amount = amount.error;

  const occurredOn = String(formData.get("occurredOn") ?? "");
  if (!isValidDate(occurredOn)) fieldErrors.occurredOn = "Choose a valid date.";

  // The account must be yours or shared. Archived accounts can't take new
  // entries, but an existing entry can stay in its archived account.
  const accountId = String(formData.get("accountId") ?? "");
  const account = isUuid(accountId) ? await getVisibleAccount(household.id, user.id, accountId) : null;
  if (!account || (account.archived && account.id !== existing?.accountId)) fieldErrors.accountId = "Choose an account.";

  const note = String(formData.get("note") ?? "").trim();
  if (note.length > 500) fieldErrors.note = "Keep it under 500 characters.";

  if (Object.keys(fieldErrors).length || !amount.ok || !account) return fail();

  if (type === "transfer") {
    const toAccountId = String(formData.get("toAccountId") ?? "");
    const to = isUuid(toAccountId) ? await getVisibleAccount(household.id, user.id, toAccountId) : null;
    if (!to || (to.archived && to.id !== existing?.toAccountId)) fieldErrors.toAccountId = "Choose where the money went.";
    else if (to.id === account.id) fieldErrors.toAccountId = "Choose a different account.";
    if (!to || fieldErrors.toAccountId) return fail();

    // How much arrived, in the receiving account's currency.
    let toAmount = amount.value;
    if (to.currency !== account.currency) {
      const typed = String(formData.get("toAmount") ?? "").trim();
      if (typed) {
        const parsed = parseAmount(typed);
        if (!parsed.ok) fieldErrors.toAmount = parsed.error;
        else toAmount = parsed.value;
      } else {
        const [fromRate, toRate] = await Promise.all([
          getRate(household.id, account.currency, base, occurredOn),
          getRate(household.id, to.currency, base, occurredOn),
        ]);
        if (!fromRate || !toRate) fieldErrors.toAmount = `Enter how much arrived in ${to.currency}.`;
        else toAmount = convertAmount(amount.value, divideRates(fromRate.rate, toRate.rate));
      }
    }

    let baseAmount = amount.value;
    let fxRate: string | null = null;
    if (account.currency !== base) {
      if (to.currency === base) baseAmount = toAmount;
      else {
        const resolved = await resolveBaseAmount({ householdId: household.id, base, currency: account.currency, amount: amount.value, date: occurredOn });
        if (!resolved.ok) fieldErrors.amount = resolved.error;
        else ({ baseAmount, fxRate } = resolved);
      }
    }

    const rawGoal = String(formData.get("goalId") ?? "");
    let goalId: string | null = null;
    if (rawGoal) {
      const [goal] = isUuid(rawGoal)
        ? await db
            .select()
            .from(goals)
            .where(and(eq(goals.id, rawGoal), eq(goals.householdId, household.id), goalVisibleTo(user.id)))
            .limit(1)
        : [];
      if (!goal || (goal.archived && goal.id !== existing?.goalId)) fieldErrors.goalId = "Choose a goal.";
      else if (goal.accountId !== to.id && goal.accountId !== account.id) {
        fieldErrors.goalId = "This goal's money is kept in another account.";
      } else goalId = goal.id;
    }

    if (Object.keys(fieldErrors).length) return fail();
    return {
      ok: true,
      values: {
        type: "transfer",
        amount: amount.value,
        currency: account.currency,
        baseAmount,
        fxRate,
        occurredOn,
        accountId: account.id,
        toAccountId: to.id,
        toAmount,
        goalId,
        tripId: null,
        categoryId: null,
        merchant: null,
        note: note || null,
        paidBy: existing?.paidBy ?? user.id,
        visibility: account.visibility === "household" && to.visibility === "household" ? "household" : "private",
      },
    };
  }

  // Expense or income. Spending in another currency works from an account in
  // that currency (travel cash) or from a base-currency account, like a card
  // used abroad, where the account is charged the RM amount.
  const currency = String(formData.get("currency") ?? account.currency).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) fieldErrors.currency = "Choose a currency.";
  else if (currency !== account.currency && account.currency !== base) {
    fieldErrors.currency = `${account.name} is in ${account.currency}. Use ${account.currency}, or pay from a ${base} account.`;
  }
  let baseAmount = amount.value;
  let fxRate: string | null = null;
  if (!fieldErrors.currency) {
    const resolved = await resolveBaseAmount({
      householdId: household.id,
      base,
      currency,
      amount: amount.value,
      date: occurredOn,
      typed: String(formData.get("baseAmount") ?? ""),
    });
    if (!resolved.ok) fieldErrors.baseAmount = resolved.error;
    else ({ baseAmount, fxRate } = resolved);
  }

  const rawCategory = String(formData.get("categoryId") ?? "");
  let categoryId: string | null = null;
  if (rawCategory) {
    const [category] = isUuid(rawCategory)
      ? await db
          .select()
          .from(categories)
          .where(and(eq(categories.id, rawCategory), eq(categories.householdId, household.id)))
          .limit(1)
      : [];
    if (!category || category.kind !== type) fieldErrors.categoryId = "Choose a category that matches the type.";
    else categoryId = category.id;
  }

  const rawTrip = String(formData.get("tripId") ?? "");
  let tripId: string | null = null;
  if (rawTrip) {
    const trip = isUuid(rawTrip) ? await getVisibleTrip(household.id, user.id, rawTrip) : null;
    if (!trip) fieldErrors.tripId = "Choose a trip.";
    else tripId = trip.id;
  }

  // Who paid: any active member, or whoever already paid for an existing entry.
  const rawPaidBy = String(formData.get("paidBy") ?? "") || user.id;
  let paidBy = user.id;
  if (rawPaidBy !== user.id) {
    const [member] = isUuid(rawPaidBy)
      ? await db
          .select()
          .from(users)
          .where(and(eq(users.id, rawPaidBy), eq(users.householdId, household.id)))
          .limit(1)
      : [];
    if (!member || (member.disabled && member.id !== existing?.paidBy)) fieldErrors.paidBy = "Choose who paid.";
    else paidBy = member.id;
  }

  const merchant = String(formData.get("merchant") ?? "").trim();
  if (merchant.length > 120) fieldErrors.merchant = "Keep it under 120 characters.";

  if (Object.keys(fieldErrors).length) return fail();
  return {
    ok: true,
    values: {
      type: type as "expense" | "income",
      amount: amount.value,
      currency,
      baseAmount,
      fxRate,
      occurredOn,
      accountId: account.id,
      toAccountId: null,
      toAmount: null,
      goalId: null,
      tripId,
      categoryId,
      merchant: merchant || null,
      note: note || null,
      paidBy,
      // Entries in a shared account are visible anyway.
      visibility: account.visibility === "household" || formData.get("share") === "on" ? "household" : "private",
    },
  };
}

function revalidateAll() {
  revalidatePath("/", "layout");
}

/** Where to go after saving: back to the goal, debt or trip the form was opened from. */
function returnPath(formData: FormData, fallback: string) {
  const to = String(formData.get("returnTo") ?? "");
  return /^\/(goals|debts|trips|accounts)(\/[0-9a-f-]{36})?$/.test(to) ? `${to}?saved=1` : fallback;
}

export async function createTransaction(_prev: FormState, formData: FormData): Promise<FormState> {
  const current = await requireUser();
  if (current.user.role === "viewer") return { error: "Viewers can't add entries." };
  const parsed = await parseTransactionForm(current, formData);
  if (!parsed.ok) return parsed.state;
  await db.insert(transactions).values({
    ...parsed.values,
    householdId: current.household.id,
    createdBy: current.user.id,
  });
  revalidateAll();
  const v = parsed.values;
  if (formData.get("intent") === "another") {
    const sp = new URLSearchParams({ type: v.type ?? "expense", account: v.accountId, date: v.occurredOn, saved: "1" });
    if (v.tripId) sp.set("trip", v.tripId);
    if (v.type !== "transfer" && v.currency) sp.set("currency", v.currency);
    redirect(`/add?${sp.toString()}`);
  }
  redirect(returnPath(formData, "/activity?saved=1"));
}

export async function updateTransaction(_prev: FormState, formData: FormData): Promise<FormState> {
  const current = await requireUser();
  const id = String(formData.get("id") ?? "");
  const existing = isUuid(id) ? await getTransactionFor(current.household.id, current.user.id, id) : null;
  if (!existing) return { error: "This entry no longer exists." };
  if (!canEditTransaction(existing, current.user.id, current.user.role)) return { error: "You can't change this entry." };
  const parsed = await parseTransactionForm(current, formData, existing);
  if (!parsed.ok) return parsed.state;
  await db
    .update(transactions)
    .set({ ...parsed.values, updatedAt: new Date() })
    .where(and(eq(transactions.id, id), eq(transactions.householdId, current.household.id)));
  revalidateAll();
  redirect(returnPath(formData, "/activity?saved=1"));
}

export async function deleteTransaction(formData: FormData) {
  const current = await requireUser();
  const id = String(formData.get("id") ?? "");
  const existing = isUuid(id) ? await getTransactionFor(current.household.id, current.user.id, id) : null;
  if (existing && canEditTransaction(existing, current.user.id, current.user.role)) {
    await db.delete(transactions).where(and(eq(transactions.id, id), eq(transactions.householdId, current.household.id)));
  }
  revalidateAll();
  redirect("/activity?deleted=1");
}
