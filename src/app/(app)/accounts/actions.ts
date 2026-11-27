"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { requireUser } from "@/lib/auth";
import { ACCOUNT_TYPES } from "@/lib/defaults";
import { echoValues } from "@/lib/form-values";
import { parseAmount } from "@/lib/money";
import { isUuid } from "@/lib/queries";

function parseAccountForm(formData: FormData) {
  const fieldErrors: Record<string, string> = {};
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fieldErrors.name = "Give the account a name.";
  else if (name.length > 60) fieldErrors.name = "Keep it under 60 characters.";
  const type = String(formData.get("type") ?? "");
  if (!ACCOUNT_TYPES.some((t) => t.value === type)) fieldErrors.type = "Choose a type.";
  const opening = parseAmount(String(formData.get("openingBalance") ?? "0") || "0", {
    allowNegative: true,
    allowZero: true,
  });
  if (!opening.ok) fieldErrors.openingBalance = opening.error;
  return {
    fieldErrors,
    values: {
      name,
      type: type as (typeof ACCOUNT_TYPES)[number]["value"],
      openingBalance: opening.ok ? opening.value : "0.00",
    },
  };
}

export async function createAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  const { fieldErrors, values } = parseAccountForm(formData);
  if (Object.keys(fieldErrors).length) return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
  await db.insert(accounts).values({
    ...values,
    householdId: household.id,
    ownerId: user.id,
    currency: household.baseCurrency,
  });
  revalidatePath("/", "layout");
  redirect("/accounts");
}

export async function updateAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  const { household } = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return { error: "This account no longer exists." };
  const { fieldErrors, values } = parseAccountForm(formData);
  if (Object.keys(fieldErrors).length) return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
  await db
    .update(accounts)
    .set(values)
    .where(and(eq(accounts.id, id), eq(accounts.householdId, household.id)));
  revalidatePath("/", "layout");
  redirect("/accounts");
}

export async function setAccountArchived(formData: FormData) {
  const { household } = await requireUser();
  const id = String(formData.get("id") ?? "");
  const archived = formData.get("archived") === "1";
  if (isUuid(id)) {
    await db
      .update(accounts)
      .set({ archived })
      .where(and(eq(accounts.id, id), eq(accounts.householdId, household.id)));
  }
  revalidatePath("/", "layout");
  redirect("/accounts");
}
