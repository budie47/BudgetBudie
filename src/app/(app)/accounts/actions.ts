"use server";

import { and, eq, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { accounts, transactions } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { requireUser } from "@/lib/auth";
import { ACCOUNT_TYPES, CURRENCIES, DEBT_KINDS, isDebtType, type AccountTypeValue } from "@/lib/defaults";
import { echoValues } from "@/lib/form-values";
import { parseAmount, subtractAmounts, sumAmounts } from "@/lib/money";
import { getAccountsWithBalances, isUuid } from "@/lib/queries";

function optionalAmount(formData: FormData, name: string, fieldErrors: Record<string, string>) {
  const raw = String(formData.get(name) ?? "").trim();
  if (!raw) return null;
  const parsed = parseAmount(raw);
  if (!parsed.ok) fieldErrors[name] = parsed.error;
  return parsed.ok ? parsed.value : null;
}

function parseAccountForm(formData: FormData) {
  const fieldErrors: Record<string, string> = {};
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fieldErrors.name = "Give the account a name.";
  else if (name.length > 60) fieldErrors.name = "Keep it under 60 characters.";
  const type = String(formData.get("type") ?? "") as AccountTypeValue;
  if (!ACCOUNT_TYPES.some((t) => t.value === type)) fieldErrors.type = "Choose a type.";
  const currency = String(formData.get("currency") ?? "");
  if (!CURRENCIES.includes(currency)) fieldErrors.currency = "Choose a currency.";
  const debt = isDebtType(type);

  // Debts are entered as the amount owed and stored as a negative balance.
  const opening = parseAmount(String(formData.get("openingBalance") ?? "0") || "0", { allowNegative: true, allowZero: true });
  if (!opening.ok) fieldErrors.openingBalance = opening.error;
  const openingBalance = opening.ok ? (debt ? subtractAmounts("0", opening.value) : opening.value) : "0.00";

  let debtKind: (typeof DEBT_KINDS)[number]["value"] | null = null;
  let originalAmount: string | null = null;
  let monthlyPayment: string | null = null;
  let interestRate: string | null = null;
  let dueDay: number | null = null;
  if (debt) {
    if (type === "loan") {
      const kind = String(formData.get("debtKind") ?? "");
      debtKind = DEBT_KINDS.find((k) => k.value === kind)?.value ?? "other";
      originalAmount = optionalAmount(formData, "originalAmount", fieldErrors);
      const rate = String(formData.get("interestRate") ?? "").trim().replace("%", "");
      if (rate) {
        if (!/^\d{1,2}(\.\d{1,3})?$/.test(rate)) fieldErrors.interestRate = "Use a number like 4.2, up to 3 decimals.";
        else interestRate = rate;
      }
    }
    monthlyPayment = optionalAmount(formData, "monthlyPayment", fieldErrors);
    const day = String(formData.get("dueDay") ?? "").trim();
    if (day) {
      const n = Number(day);
      if (!Number.isInteger(n) || n < 1 || n > 31) fieldErrors.dueDay = "Use a day from 1 to 31.";
      else dueDay = n;
    }
  }

  return {
    fieldErrors,
    values: {
      name,
      type,
      currency,
      openingBalance,
      visibility: (formData.get("share") === "on" ? "household" : "private") as "household" | "private",
      debtKind,
      originalAmount,
      monthlyPayment,
      interestRate,
      dueDay,
    },
  };
}

function afterSave(formData: FormData, fallback: string) {
  const to = String(formData.get("returnTo") ?? "");
  return /^\/(debts|goals|accounts)$/.test(to) ? to : fallback;
}

export async function createAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  if (user.role === "viewer") return { error: "Viewers can't add accounts." };
  const { fieldErrors, values } = parseAccountForm(formData);
  if (Object.keys(fieldErrors).length) {
    return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
  }
  await db.insert(accounts).values({ ...values, householdId: household.id, ownerId: user.id });
  revalidatePath("/", "layout");
  redirect(afterSave(formData, isDebtType(values.type) ? "/debts" : "/accounts"));
}

async function entryCount(accountId: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(transactions)
    .where(or(eq(transactions.accountId, accountId), eq(transactions.toAccountId, accountId)));
  return row?.n ?? 0;
}

// Only the owner of an account can change it.
export async function updateAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  const id = String(formData.get("id") ?? "");
  const [account] = isUuid(id)
    ? await db
        .select()
        .from(accounts)
        .where(and(eq(accounts.id, id), eq(accounts.householdId, household.id), eq(accounts.ownerId, user.id)))
        .limit(1)
    : [];
  if (!account) return { error: "Only the owner of this account can change it." };
  const { fieldErrors, values } = parseAccountForm(formData);
  // Entries are recorded in the account's currency, so it's fixed once there are any.
  if (values.currency !== account.currency && (await entryCount(account.id)) > 0) {
    fieldErrors.currency = "This account already has entries in its currency, so it can't change.";
  }
  if (Object.keys(fieldErrors).length) {
    return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
  }
  await db.update(accounts).set(values).where(eq(accounts.id, account.id));
  revalidatePath("/", "layout");
  redirect(afterSave(formData, isDebtType(values.type) ? "/debts" : "/accounts"));
}

/**
 * Sets a debt's balance to match a statement, for example after interest was
 * added. It changes the starting balance rather than adding an entry, so
 * spending and income totals aren't affected.
 */
export async function correctBalance(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  const id = String(formData.get("id") ?? "");
  const account = isUuid(id) ? (await getAccountsWithBalances(household.id, user.id, true)).find((a) => a.id === id) : null;
  if (!account || account.ownerId !== user.id) return { error: "Only the owner of this account can change it." };
  const debt = isDebtType(account.type);
  const target = parseAmount(String(formData.get("balance") ?? ""), { allowNegative: true, allowZero: true });
  if (!target.ok) return { error: target.error, values: echoValues(formData) };
  const wanted = debt ? subtractAmounts("0", target.value) : target.value;
  const openingBalance = sumAmounts([account.openingBalance, subtractAmounts(wanted, account.balance)]);
  await db.update(accounts).set({ openingBalance }).where(eq(accounts.id, account.id));
  revalidatePath("/", "layout");
  return { ok: "Balance updated." };
}

export async function setAccountArchived(formData: FormData) {
  const { user, household } = await requireUser();
  const id = String(formData.get("id") ?? "");
  const archived = formData.get("archived") === "1";
  if (isUuid(id)) {
    await db
      .update(accounts)
      .set({ archived })
      .where(and(eq(accounts.id, id), eq(accounts.householdId, household.id), eq(accounts.ownerId, user.id)));
  }
  revalidatePath("/", "layout");
  redirect("/accounts");
}
