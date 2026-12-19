"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { categories, goals, recurring } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { isValidDate } from "@/lib/dates";
import { echoValues } from "@/lib/form-values";
import { goalVisibleTo } from "@/lib/goals";
import { parseAmount } from "@/lib/money";
import { getVisibleAccount, isUuid } from "@/lib/queries";
import { addRecurringEntry, skipRecurring } from "@/lib/recurring";

async function parseRecurringForm({ user, household }: CurrentUser, formData: FormData) {
  const fieldErrors: Record<string, string> = {};
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fieldErrors.name = "Give it a name, like Electricity or Netflix.";
  else if (name.length > 60) fieldErrors.name = "Keep it under 60 characters.";
  const type = String(formData.get("type") ?? "");
  if (type !== "expense" && type !== "income" && type !== "transfer") fieldErrors.type = "Choose a type.";
  const amount = parseAmount(String(formData.get("amount") ?? ""));
  if (!amount.ok) fieldErrors.amount = amount.error;

  const account = await (async () => {
    const id = String(formData.get("accountId") ?? "");
    return isUuid(id) ? getVisibleAccount(household.id, user.id, id) : null;
  })();
  if (!account || account.archived) fieldErrors.accountId = "Choose an account.";

  let toAccountId: string | null = null;
  let goalId: string | null = null;
  let categoryId: string | null = null;
  let currency = account?.currency ?? household.baseCurrency;
  if (type === "transfer") {
    const id = String(formData.get("toAccountId") ?? "");
    const to = isUuid(id) ? await getVisibleAccount(household.id, user.id, id) : null;
    if (!to || to.archived || to.id === account?.id) fieldErrors.toAccountId = "Choose a different account to move the money to.";
    else toAccountId = to.id;
    const rawGoal = String(formData.get("goalId") ?? "");
    if (rawGoal) {
      const [goal] = isUuid(rawGoal)
        ? await db
            .select()
            .from(goals)
            .where(and(eq(goals.id, rawGoal), eq(goals.householdId, household.id), goalVisibleTo(user.id), eq(goals.archived, false)))
            .limit(1)
        : [];
      if (!goal) fieldErrors.goalId = "Choose a pot.";
      else if (goal.accountId !== toAccountId && goal.accountId !== account?.id) fieldErrors.goalId = "This pot's money is kept in another account.";
      else goalId = goal.id;
    }
  } else {
    const chosen = String(formData.get("currency") ?? currency).toUpperCase();
    if (!/^[A-Z]{3}$/.test(chosen)) fieldErrors.currency = "Choose a currency.";
    else if (account && chosen !== account.currency && account.currency !== household.baseCurrency) {
      fieldErrors.currency = `${account.name} is in ${account.currency}.`;
    } else currency = chosen;
    const rawCategory = String(formData.get("categoryId") ?? "");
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
  }

  const frequency = String(formData.get("frequency") ?? "");
  if (frequency !== "weekly" && frequency !== "monthly" && frequency !== "yearly") fieldErrors.frequency = "Choose how often.";
  const every = Number(formData.get("every") ?? 1);
  if (!Number.isInteger(every) || every < 1 || every > 52) fieldErrors.every = "Use a number from 1 to 52.";
  const nextDate = String(formData.get("nextDate") ?? "");
  if (!isValidDate(nextDate)) fieldErrors.nextDate = "Choose the next date it's due.";
  const endDate = String(formData.get("endDate") ?? "");
  if (endDate && !isValidDate(endDate)) fieldErrors.endDate = "Choose a valid date, or leave it empty.";
  else if (endDate && isValidDate(nextDate) && endDate < nextDate) fieldErrors.endDate = "The end date is before the next date.";
  const merchant = String(formData.get("merchant") ?? "").trim();
  if (merchant.length > 120) fieldErrors.merchant = "Keep it under 120 characters.";

  return {
    fieldErrors,
    values: {
      name,
      type: type as "expense" | "income" | "transfer",
      amount: amount.ok ? amount.value : "0",
      currency,
      accountId: account?.id ?? "",
      toAccountId,
      goalId,
      categoryId,
      merchant: type === "transfer" ? null : merchant || null,
      frequency: frequency as "weekly" | "monthly" | "yearly",
      every,
      anchorDay: isValidDate(nextDate) ? Number(nextDate.slice(8, 10)) : 1,
      nextDate,
      endDate: endDate || null,
      autoAdd: formData.get("autoAdd") === "on",
      visibility: (formData.get("share") === "on" ? "household" : "private") as "household" | "private",
    },
  };
}

function fail(fieldErrors: Record<string, string>, formData: FormData): FormState {
  return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
}

export async function createRecurring(_prev: FormState, formData: FormData): Promise<FormState> {
  const current = await requireUser();
  if (current.user.role === "viewer") return { error: "Viewers can't add bills." };
  const { fieldErrors, values } = await parseRecurringForm(current, formData);
  if (Object.keys(fieldErrors).length) return fail(fieldErrors, formData);
  await db.insert(recurring).values({ ...values, householdId: current.household.id, ownerId: current.user.id });
  revalidatePath("/", "layout");
  redirect("/recurring?saved=1");
}

async function ownBill(householdId: string, userId: string, id: string) {
  if (!isUuid(id)) return null;
  const [r] = await db
    .select()
    .from(recurring)
    .where(and(eq(recurring.id, id), eq(recurring.householdId, householdId), eq(recurring.ownerId, userId)))
    .limit(1);
  return r ?? null;
}

// Only the person who set up a bill can change it or mark it paid, since its
// entries are added in their name.
export async function updateRecurring(_prev: FormState, formData: FormData): Promise<FormState> {
  const current = await requireUser();
  const bill = await ownBill(current.household.id, current.user.id, String(formData.get("id") ?? ""));
  if (!bill) return { error: "Only the person who set up this bill can change it." };
  const { fieldErrors, values } = await parseRecurringForm(current, formData);
  if (Object.keys(fieldErrors).length) return fail(fieldErrors, formData);
  await db
    .update(recurring)
    .set({ ...values, active: bill.active && (!values.endDate || values.nextDate <= values.endDate) })
    .where(eq(recurring.id, bill.id));
  revalidatePath("/", "layout");
  redirect("/recurring?saved=1");
}

export async function markRecurringPaid(formData: FormData) {
  const { user, household } = await requireUser();
  const bill = await ownBill(household.id, user.id, String(formData.get("id") ?? ""));
  const id = bill?.active ? await addRecurringEntry(bill, household) : null;
  revalidatePath("/", "layout");
  redirect(id ? `/transactions/${id}?bill=1` : String(formData.get("back") ?? "") === "/" ? "/" : "/recurring");
}

export async function skipRecurringOnce(formData: FormData) {
  const { user, household } = await requireUser();
  const bill = await ownBill(household.id, user.id, String(formData.get("id") ?? ""));
  if (bill?.active) await skipRecurring(bill);
  revalidatePath("/", "layout");
  redirect(String(formData.get("back") ?? "") === "/" ? "/" : "/recurring");
}

export async function setRecurringActive(formData: FormData) {
  const { user, household } = await requireUser();
  const bill = await ownBill(household.id, user.id, String(formData.get("id") ?? ""));
  if (bill) await db.update(recurring).set({ active: formData.get("active") === "1" }).where(eq(recurring.id, bill.id));
  revalidatePath("/", "layout");
  redirect("/recurring");
}

/** Entries already added stay; they just stop being linked to the bill. */
export async function deleteRecurring(formData: FormData) {
  const { user, household } = await requireUser();
  const bill = await ownBill(household.id, user.id, String(formData.get("id") ?? ""));
  if (bill) await db.delete(recurring).where(eq(recurring.id, bill.id));
  revalidatePath("/", "layout");
  redirect("/recurring");
}
