"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { accounts, categories, transactions } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { requireUser } from "@/lib/auth";
import { isValidDate } from "@/lib/dates";
import { echoValues } from "@/lib/form-values";
import { parseAmount } from "@/lib/money";
import { isUuid } from "@/lib/queries";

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
      };
    };

async function parseTransactionForm(householdId: string, formData: FormData, existingAccountId?: string): Promise<Parsed> {
  const fieldErrors: Record<string, string> = {};
  const type = formData.get("type");
  if (type !== "expense" && type !== "income") fieldErrors.type = "Choose expense or income.";

  const amount = parseAmount(String(formData.get("amount") ?? ""));
  if (!amount.ok) fieldErrors.amount = amount.error;

  const occurredOn = String(formData.get("occurredOn") ?? "");
  if (!isValidDate(occurredOn)) fieldErrors.occurredOn = "Choose a valid date.";

  const accountId = String(formData.get("accountId") ?? "");
  let currency = "MYR";
  if (!isUuid(accountId)) {
    fieldErrors.accountId = "Choose an account.";
  } else {
    const [account] = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.householdId, householdId)))
      .limit(1);
    // Archived accounts can't take new entries, but existing entries can keep theirs.
    if (!account || (account.archived && account.id !== existingAccountId)) fieldErrors.accountId = "Choose an account.";
    else currency = account.currency;
  }

  const rawCategory = String(formData.get("categoryId") ?? "");
  let categoryId: string | null = null;
  if (rawCategory) {
    const [category] = isUuid(rawCategory)
      ? await db
          .select()
          .from(categories)
          .where(and(eq(categories.id, rawCategory), eq(categories.householdId, householdId)))
          .limit(1)
      : [];
    if (!category || category.kind !== type) fieldErrors.categoryId = "Choose a category that matches the type.";
    else categoryId = category.id;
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
    },
  };
}

function revalidateAll() {
  revalidatePath("/", "layout");
}

export async function createTransaction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  const parsed = await parseTransactionForm(household.id, formData);
  if (!parsed.ok) return parsed.state;
  await db.insert(transactions).values({
    ...parsed.values,
    householdId: household.id,
    paidBy: user.id,
    createdBy: user.id,
  });
  revalidateAll();
  if (formData.get("intent") === "another") {
    redirect(`/add?type=${parsed.values.type}&account=${parsed.values.accountId}&date=${parsed.values.occurredOn}&saved=1`);
  }
  redirect("/activity?saved=1");
}

export async function updateTransaction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { household } = await requireUser();
  const id = String(formData.get("id") ?? "");
  const existing = isUuid(id)
    ? (
        await db
          .select()
          .from(transactions)
          .where(and(eq(transactions.id, id), eq(transactions.householdId, household.id)))
          .limit(1)
      )[0]
    : undefined;
  if (!existing) return { error: "This entry no longer exists." };
  const parsed = await parseTransactionForm(household.id, formData, existing.accountId);
  if (!parsed.ok) return parsed.state;
  await db
    .update(transactions)
    .set({ ...parsed.values, updatedAt: new Date() })
    .where(and(eq(transactions.id, id), eq(transactions.householdId, household.id)));
  revalidateAll();
  redirect("/activity?saved=1");
}

export async function deleteTransaction(formData: FormData) {
  const { household } = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (isUuid(id)) {
    await db.delete(transactions).where(and(eq(transactions.id, id), eq(transactions.householdId, household.id)));
  }
  revalidateAll();
  redirect("/activity?deleted=1");
}
