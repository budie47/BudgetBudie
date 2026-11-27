"use server";

import { and, eq, ne, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { budgets, categories } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/dates";
import { echoValues } from "@/lib/form-values";
import { parseAmount } from "@/lib/money";
import { isUuid } from "@/lib/queries";

async function parseBudgetForm(householdId: string, formData: FormData) {
  const fieldErrors: Record<string, string> = {};
  const categoryId = String(formData.get("categoryId") ?? "");
  const [category] = isUuid(categoryId)
    ? await db
        .select()
        .from(categories)
        .where(and(eq(categories.id, categoryId), eq(categories.householdId, householdId)))
        .limit(1)
    : [];
  if (!category || category.kind !== "expense") fieldErrors.categoryId = "Choose a spending category.";
  const amount = parseAmount(String(formData.get("amount") ?? ""));
  if (!amount.ok) fieldErrors.amount = amount.error;
  return {
    fieldErrors,
    values: {
      categoryId,
      amount: amount.ok ? amount.value : "0",
      visibility: (formData.get("share") === "on" ? "household" : "private") as "household" | "private",
      rollover: formData.get("rollover") === "on",
    },
  };
}

/**
 * Each person sees at most one budget per category, so the same spending is
 * never counted against two budgets they can see.
 */
async function findClash(
  householdId: string,
  userId: string,
  values: { categoryId: string; visibility: "household" | "private" },
  excludeId?: string,
) {
  const conditions = [
    eq(budgets.householdId, householdId),
    eq(budgets.categoryId, values.categoryId),
    eq(budgets.archived, false),
  ];
  // A shared budget clashes with any budget for the category; a private one
  // with your own or a shared one.
  if (values.visibility === "private") {
    conditions.push(or(eq(budgets.ownerId, userId), eq(budgets.visibility, "household"))!);
  }
  if (excludeId) conditions.push(ne(budgets.id, excludeId));
  const [clash] = await db.select({ id: budgets.id }).from(budgets).where(and(...conditions)).limit(1);
  return clash;
}

export async function createBudget(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  if (user.role === "viewer") return { error: "Viewers can't add budgets." };
  const { fieldErrors, values } = await parseBudgetForm(household.id, formData);
  if (Object.keys(fieldErrors).length) {
    return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
  }
  if (await findClash(household.id, user.id, values)) {
    return {
      error: "There's already a budget for this category that you can see. Edit that one instead.",
      fieldErrors: { categoryId: "Already has a budget." },
      values: echoValues(formData),
    };
  }
  await db.insert(budgets).values({
    ...values,
    householdId: household.id,
    ownerId: user.id,
    startMonth: `${todayIn(household.timezone).slice(0, 7)}-01`,
  });
  revalidatePath("/", "layout");
  redirect("/budgets");
}

// Shared budgets can be changed by any adult member; private ones by their owner.
async function findEditableBudget(householdId: string, userId: string, id: string) {
  if (!isUuid(id)) return null;
  const [b] = await db
    .select()
    .from(budgets)
    .where(
      and(
        eq(budgets.id, id),
        eq(budgets.householdId, householdId),
        or(eq(budgets.ownerId, userId), eq(budgets.visibility, "household")),
      ),
    )
    .limit(1);
  return b ?? null;
}

export async function updateBudget(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  if (user.role === "viewer") return { error: "Viewers can't change budgets." };
  const existing = await findEditableBudget(household.id, user.id, String(formData.get("id") ?? ""));
  if (!existing) return { error: "This budget no longer exists." };
  const { fieldErrors, values } = await parseBudgetForm(household.id, formData);
  // Only the owner can make a budget private again.
  if (existing.ownerId !== user.id) values.visibility = existing.visibility;
  if (Object.keys(fieldErrors).length) {
    return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
  }
  if (await findClash(household.id, existing.ownerId, values, existing.id)) {
    return {
      error: "There's already a budget for this category that you can see.",
      fieldErrors: { categoryId: "Already has a budget." },
      values: echoValues(formData),
    };
  }
  await db.update(budgets).set(values).where(eq(budgets.id, existing.id));
  revalidatePath("/", "layout");
  redirect("/budgets");
}

export async function deleteBudget(formData: FormData) {
  const { user, household } = await requireUser();
  if (user.role === "viewer") redirect("/budgets");
  const existing = await findEditableBudget(household.id, user.id, String(formData.get("id") ?? ""));
  // Archived rather than deleted, so nothing that refers to it breaks.
  if (existing) await db.update(budgets).set({ archived: true }).where(eq(budgets.id, existing.id));
  revalidatePath("/", "layout");
  redirect("/budgets");
}
