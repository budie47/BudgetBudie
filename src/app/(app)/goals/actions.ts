"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { goals, potMoves, type Goal } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { isValidDate, todayIn } from "@/lib/dates";
import { CATEGORY_COLORS, isDebtType } from "@/lib/defaults";
import { echoValues } from "@/lib/form-values";
import { getGoals, goalHasMoney } from "@/lib/goals";
import { compareAmounts, formatMoney, parseAmount } from "@/lib/money";
import { getCardsWithoutPot } from "@/lib/pots";
import { getVisibleAccount, isUuid } from "@/lib/queries";

async function parseGoalForm({ user, household }: CurrentUser, formData: FormData, existing?: Goal) {
  const fieldErrors: Record<string, string> = {};
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fieldErrors.name = "Give the pot a name.";
  else if (name.length > 60) fieldErrors.name = "Keep it under 60 characters.";
  // A pot that pays a credit card fills and empties every month, so it has no target.
  const cardId = String(formData.get("cardAccountId") ?? "");
  const forCard = cardId !== "";
  const rawTarget = forCard ? "" : String(formData.get("targetAmount") ?? "").trim();
  const target = rawTarget ? parseAmount(rawTarget) : null;
  if (target && !target.ok) fieldErrors.targetAmount = target.error;
  const starting = parseAmount(String(formData.get("startingAmount") ?? "") || "0", { allowZero: true });
  if (!starting.ok) fieldErrors.startingAmount = starting.error;
  const targetDate = forCard ? "" : String(formData.get("targetDate") ?? "");
  if (targetDate && !isValidDate(targetDate)) fieldErrors.targetDate = "Choose a valid date, or leave it empty.";
  else if (targetDate && !rawTarget) fieldErrors.targetAmount = "Enter a target to go with the date, or clear the date.";
  const accountId = String(formData.get("accountId") ?? "");
  const account = isUuid(accountId) ? await getVisibleAccount(household.id, user.id, accountId) : null;
  if (!account || isDebtType(account.type) || (account.archived && account.id !== existing?.accountId)) {
    fieldErrors.accountId = "Choose the account where you keep this money.";
  }
  let cardPayDay: number | null = null;
  if (forCard) {
    const card = (await getCardsWithoutPot(household.id, user.id, existing?.id)).find((c) => c.id === cardId);
    if (!card) fieldErrors.cardAccountId = "Choose a credit card that doesn't have a pot yet.";
    else if (account && card.currency !== account.currency) fieldErrors.cardAccountId = `This card is in ${card.currency}, but ${account.name} is in ${account.currency}.`;
    cardPayDay = Number(formData.get("cardPayDay") ?? 1);
    if (!Number.isInteger(cardPayDay) || cardPayDay < 1 || cardPayDay > 31) fieldErrors.cardPayDay = "Use a day from 1 to 31.";
  }
  const color = String(formData.get("color") ?? "");
  return {
    fieldErrors,
    values: {
      name,
      targetAmount: target?.ok ? target.value : null,
      startingAmount: starting.ok ? starting.value : "0",
      targetDate: targetDate || null,
      accountId,
      color: CATEGORY_COLORS.includes(color) ? color : CATEGORY_COLORS[0],
      visibility: (formData.get("share") === "on" ? "household" : "private") as "household" | "private",
      isEmergencyFund: !forCard && formData.get("emergencyFund") === "on",
      cardAccountId: forCard ? cardId : null,
      cardPayDay,
      cardLinkedAt: forCard ? (existing?.cardAccountId === cardId && existing.cardLinkedAt ? existing.cardLinkedAt : new Date()) : null,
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
  if (current.user.role === "viewer") return { error: "Viewers can't add pots." };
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

// Only the pot's owner can change it.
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
  if (!goal) return { error: "Only the person who created this pot can change it." };
  const { fieldErrors, values } = await parseGoalForm(current, formData, goal);
  // Transfers count towards a pot by which account they went in or out of,
  // so the account can't change once money has moved.
  if (values.accountId !== goal.accountId && (await goalHasMoney(goal.id))) {
    fieldErrors.accountId = "Money has already moved in or out of this pot, so its account can't change.";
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
  const archived = formData.get("archived") === "1";
  if (isUuid(id)) {
    const mine = and(eq(goals.id, id), eq(goals.householdId, household.id), eq(goals.ownerId, user.id));
    const [goal] = await db.select().from(goals).where(mine).limit(1);
    // A restored pot lets go of its card if another pot has taken it over.
    const taken =
      !archived && goal?.cardAccountId ? !(await getCardsWithoutPot(household.id, user.id)).some((c) => c.id === goal.cardAccountId) : false;
    await db
      .update(goals)
      .set({ archived, ...(taken ? { cardAccountId: null, cardPayDay: null, cardLinkedAt: null } : {}) })
      .where(mine);
  }
  revalidatePath("/", "layout");
  redirect("/goals");
}

/** Moves money between two pots in the same account, or between a pot and money that isn't in one. */
export async function movePotMoney(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  if (user.role === "viewer") return { error: "Viewers can't move money." };
  const fieldErrors: Record<string, string> = {};
  const amount = parseAmount(String(formData.get("amount") ?? ""));
  if (!amount.ok) fieldErrors.amount = amount.error;
  const occurredOn = String(formData.get("occurredOn") ?? "");
  if (!isValidDate(occurredOn)) fieldErrors.occurredOn = "Choose a valid date.";
  const note = String(formData.get("note") ?? "").trim();
  if (note.length > 500) fieldErrors.note = "Keep it under 500 characters.";

  // "none" is money in the account that isn't in any pot.
  const fromId = String(formData.get("fromId") ?? "");
  const toId = String(formData.get("toId") ?? "");
  const ids = [fromId, toId].filter(isUuid);
  const pots = (await getGoals(household.id, user.id, todayIn(household.timezone), { ids })).filter((p) => p.accountVisible);
  const from = pots.find((p) => p.id === fromId);
  const to = pots.find((p) => p.id === toId);
  if (!from && fromId !== "none") fieldErrors.fromId = "Choose where the money comes from.";
  if (!to && toId !== "none") fieldErrors.toId = "Choose where the money goes.";
  else if (fromId === toId) fieldErrors.toId = "Choose a different pot.";
  else if (from && to && from.accountId !== to.accountId) {
    fieldErrors.toId = `${from.name} and ${to.name} are kept in different accounts. Record a transfer instead.`;
  }
  if (amount.ok && from && compareAmounts(from.saved, amount.value) < 0) {
    fieldErrors.amount = `${from.name} only has ${formatMoney(from.saved, from.currency)}.`;
  }
  if (Object.keys(fieldErrors).length || !amount.ok) return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
  await db.insert(potMoves).values({
    householdId: household.id,
    fromGoalId: from?.id ?? null,
    toGoalId: to?.id ?? null,
    amount: amount.value,
    occurredOn,
    note: note || null,
    createdBy: user.id,
  });
  revalidatePath("/", "layout");
  redirect("/goals?moved=1");
}

/** Undoes a move you made. Moves tied to a card entry are changed through that entry. */
export async function deletePotMove(formData: FormData) {
  const { user, household } = await requireUser();
  const id = String(formData.get("id") ?? "");
  const back = String(formData.get("back") ?? "");
  if (isUuid(id) && user.role !== "viewer") {
    await db
      .delete(potMoves)
      .where(and(eq(potMoves.id, id), eq(potMoves.householdId, household.id), eq(potMoves.createdBy, user.id), isNull(potMoves.transactionId)));
  }
  revalidatePath("/", "layout");
  redirect(isUuid(back) ? `/goals/${back}` : "/goals");
}
