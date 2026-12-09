"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { goals } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { isValidDate } from "@/lib/dates";
import { CATEGORY_COLORS, isDebtType } from "@/lib/defaults";
import { echoValues } from "@/lib/form-values";
import { goalHasTransfers } from "@/lib/goals";
import { parseAmount } from "@/lib/money";
import { getVisibleAccount, isUuid } from "@/lib/queries";

async function parseGoalForm({ user, household }: CurrentUser, formData: FormData, existingAccountId?: string) {
  const fieldErrors: Record<string, string> = {};
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fieldErrors.name = "Give the goal a name.";
  else if (name.length > 60) fieldErrors.name = "Keep it under 60 characters.";
  const target = parseAmount(String(formData.get("targetAmount") ?? ""));
  if (!target.ok) fieldErrors.targetAmount = target.error;
  const starting = parseAmount(String(formData.get("startingAmount") ?? "") || "0", { allowZero: true });
  if (!starting.ok) fieldErrors.startingAmount = starting.error;
  const targetDate = String(formData.get("targetDate") ?? "");
  if (targetDate && !isValidDate(targetDate)) fieldErrors.targetDate = "Choose a valid date, or leave it empty.";
  const accountId = String(formData.get("accountId") ?? "");
  const account = isUuid(accountId) ? await getVisibleAccount(household.id, user.id, accountId) : null;
  if (!account || isDebtType(account.type) || (account.archived && account.id !== existingAccountId)) {
    fieldErrors.accountId = "Choose the account where you keep this money.";
  }
  const color = String(formData.get("color") ?? "");
  return {
    fieldErrors,
    values: {
      name,
      targetAmount: target.ok ? target.value : "0",
      startingAmount: starting.ok ? starting.value : "0",
      targetDate: targetDate || null,
      accountId,
      color: CATEGORY_COLORS.includes(color) ? color : CATEGORY_COLORS[0],
      visibility: (formData.get("share") === "on" ? "household" : "private") as "household" | "private",
      isEmergencyFund: formData.get("emergencyFund") === "on",
    },
  };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Each person has at most one emergency fund: marking a new one unmarks the old. */
async function clearEmergencyFund(tx: Tx, ownerId: string) {
  await tx.update(goals).set({ isEmergencyFund: false }).where(and(eq(goals.ownerId, ownerId), eq(goals.isEmergencyFund, true)));
}

export async function createGoal(_prev: FormState, formData: FormData): Promise<FormState> {
  const current = await requireUser();
  if (current.user.role === "viewer") return { error: "Viewers can't add goals." };
  const { fieldErrors, values } = await parseGoalForm(current, formData);
  if (Object.keys(fieldErrors).length) return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
  const goal = await db.transaction(async (tx) => {
    if (values.isEmergencyFund) await clearEmergencyFund(tx, current.user.id);
    const [row] = await tx
      .insert(goals)
      .values({ ...values, householdId: current.household.id, ownerId: current.user.id })
      .returning({ id: goals.id });
    return row;
  });
  revalidatePath("/", "layout");
  redirect(`/goals/${goal.id}`);
}

// Only the goal's owner can change it.
export async function updateGoal(_prev: FormState, formData: FormData): Promise<FormState> {
  const current = await requireUser();
  const id = String(formData.get("id") ?? "");
  const [goal] = isUuid(id)
    ? await db
        .select()
        .from(goals)
        .where(and(eq(goals.id, id), eq(goals.householdId, current.household.id), eq(goals.ownerId, current.user.id)))
        .limit(1)
    : [];
  if (!goal) return { error: "Only the person who created this goal can change it." };
  const { fieldErrors, values } = await parseGoalForm(current, formData, goal.accountId);
  // Transfers count towards a goal by which account they went in or out of,
  // so the account can't change once money has moved.
  if (values.accountId !== goal.accountId && (await goalHasTransfers(goal.id))) {
    fieldErrors.accountId = "Money has already moved for this goal, so its account can't change.";
  }
  if (Object.keys(fieldErrors).length) return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
  await db.transaction(async (tx) => {
    if (values.isEmergencyFund) await clearEmergencyFund(tx, current.user.id);
    await tx.update(goals).set(values).where(eq(goals.id, goal.id));
  });
  revalidatePath("/", "layout");
  redirect(`/goals/${goal.id}?saved=1`);
}

export async function setGoalArchived(formData: FormData) {
  const { user, household } = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (isUuid(id)) {
    await db
      .update(goals)
      .set({ archived: formData.get("archived") === "1" })
      .where(and(eq(goals.id, id), eq(goals.householdId, household.id), eq(goals.ownerId, user.id)));
  }
  revalidatePath("/", "layout");
  redirect("/goals");
}
