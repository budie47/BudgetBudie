"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { categories, transactions, users } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { isValidDate } from "@/lib/dates";
import { echoValues } from "@/lib/form-values";
import { parseAmount } from "@/lib/money";
import { canEditTransaction, getTransactionFor, getVisibleAccount, isUuid } from "@/lib/queries";

type Parsed =
  | { ok: false; state: FormState }
  | {
      ok: true;
      values: {
        type: "expense" | "income";
        amount: string;
        occurredOn: string;
        accountId: string;
        currency: string;
        categoryId: string | null;
        merchant: string | null;
        note: string | null;
        paidBy: string;
        visibility: "private" | "household";
      };
    };

async function parseTransactionForm(
  { user, household }: CurrentUser,
  formData: FormData,
  existing?: { accountId: string; paidBy: string },
): Promise<Parsed> {
  const fieldErrors: Record<string, string> = {};
  const type = formData.get("type");
  if (type !== "expense" && type !== "income") fieldErrors.type = "Choose expense or income.";

  const amount = parseAmount(String(formData.get("amount") ?? ""));
  if (!amount.ok) fieldErrors.amount = amount.error;

  const occurredOn = String(formData.get("occurredOn") ?? "");
  if (!isValidDate(occurredOn)) fieldErrors.occurredOn = "Choose a valid date.";

  // The account must be yours or shared. Archived accounts can't take new
  // entries, but an existing entry can stay in its archived account.
  const accountId = String(formData.get("accountId") ?? "");
  let currency = household.baseCurrency;
  let accountShared = false;
  const account = isUuid(accountId) ? await getVisibleAccount(household.id, user.id, accountId) : null;
  if (!account || (account.archived && account.id !== existing?.accountId)) {
    fieldErrors.accountId = "Choose an account.";
  } else {
    currency = account.currency;
    accountShared = account.visibility === "household";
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
  const note = String(formData.get("note") ?? "").trim();
  if (note.length > 500) fieldErrors.note = "Keep it under 500 characters.";

  if (Object.keys(fieldErrors).length || !amount.ok) {
    return { ok: false, state: { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) } };
  }
  return {
    ok: true,
    values: {
      type: type as "expense" | "income",
      amount: amount.value,
      occurredOn,
      accountId,
      currency,
      categoryId,
      merchant: merchant || null,
      note: note || null,
      paidBy,
      // Entries in a shared account are visible anyway.
      visibility: accountShared || formData.get("share") === "on" ? "household" : "private",
    },
  };
}

function revalidateAll() {
  revalidatePath("/", "layout");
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
  if (formData.get("intent") === "another") {
    redirect(`/add?type=${parsed.values.type}&account=${parsed.values.accountId}&date=${parsed.values.occurredOn}&saved=1`);
  }
  redirect("/activity?saved=1");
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
  redirect("/activity?saved=1");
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
