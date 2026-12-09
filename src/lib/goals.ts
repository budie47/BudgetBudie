import "server-only";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, goals, transactions, users, type Visibility } from "@/db/schema";
import { addDays } from "./dates";
import { percentOf, sumAmounts } from "./money";
import { goalProjection, type GoalProjection } from "./plan-math";

export type GoalStatus = {
  id: string;
  name: string;
  color: string;
  ownerId: string;
  ownerName: string;
  visibility: Visibility;
  isEmergencyFund: boolean;
  archived: boolean;
  accountId: string;
  accountName: string;
  currency: string;
  targetAmount: string;
  startingAmount: string;
  targetDate: string | null;
  saved: string;
  percent: number;
  /** Average saved per month over the last 90 days. */
  pace: number;
  projection: GoalProjection;
};

export function goalVisibleTo(userId: string) {
  return or(eq(goals.ownerId, userId), eq(goals.visibility, "household"))!;
}

/**
 * Savings goals the user can see, with how much is saved. A goal's total is
 * its starting amount plus transfers tagged with it: into its account adds,
 * out of its account takes away. Like shared budgets, a shared goal counts
 * everyone's transfers but only shows the totals.
 */
export async function getGoals(householdId: string, userId: string, today: string, opts: { includeArchived?: boolean; ids?: string[] } = {}) {
  const conditions = [eq(goals.householdId, householdId), goalVisibleTo(userId)];
  if (!opts.includeArchived) conditions.push(eq(goals.archived, false));
  if (opts.ids) conditions.push(inArray(goals.id, opts.ids.length ? opts.ids : ["00000000-0000-0000-0000-000000000000"]));
  const rows = await db
    .select({
      id: goals.id,
      name: goals.name,
      color: goals.color,
      ownerId: goals.ownerId,
      ownerName: users.name,
      visibility: goals.visibility,
      isEmergencyFund: goals.isEmergencyFund,
      archived: goals.archived,
      accountId: goals.accountId,
      accountName: sql<string>`case when ${accounts.ownerId} = ${userId} or ${accounts.visibility} = 'household' then ${accounts.name} else 'a private account' end`,
      currency: accounts.currency,
      targetAmount: goals.targetAmount,
      startingAmount: goals.startingAmount,
      targetDate: goals.targetDate,
    })
    .from(goals)
    .innerJoin(accounts, eq(accounts.id, goals.accountId))
    .innerJoin(users, eq(users.id, goals.ownerId))
    .where(and(...conditions))
    .orderBy(asc(goals.archived), asc(goals.createdAt));
  if (!rows.length) return [];

  const since = addDays(today, -90);
  const flows = await db
    .select({
      goalId: transactions.goalId,
      total: sql<string>`coalesce(sum(case when ${transactions.toAccountId} = ${goals.accountId} then ${transactions.toAmount} when ${transactions.accountId} = ${goals.accountId} then -${transactions.amount} else 0 end), 0)`,
      recent: sql<string>`coalesce(sum(case when ${transactions.occurredOn} < ${since} then 0 when ${transactions.toAccountId} = ${goals.accountId} then ${transactions.toAmount} when ${transactions.accountId} = ${goals.accountId} then -${transactions.amount} else 0 end), 0)`,
    })
    .from(transactions)
    .innerJoin(goals, eq(goals.id, transactions.goalId))
    .where(and(eq(transactions.type, "transfer"), inArray(transactions.goalId, rows.map((r) => r.id))))
    .groupBy(transactions.goalId);

  return rows.map((g) => {
    const flow = flows.find((f) => f.goalId === g.id);
    const saved = sumAmounts([g.startingAmount, flow?.total ?? "0"]);
    const pace = Math.max(0, Number(flow?.recent ?? 0) / 3);
    return {
      ...g,
      saved,
      percent: percentOf(saved, g.targetAmount),
      pace,
      projection: goalProjection({
        saved: Number(saved),
        target: Number(g.targetAmount),
        pace,
        today,
        targetDate: g.targetDate,
      }),
    } satisfies GoalStatus;
  });
}

/** Goals the user can tag a transfer with: active, visible, and kept in one of the transfer's accounts. */
export async function getGoalOptions(householdId: string, userId: string) {
  return db
    .select({ id: goals.id, name: goals.name, accountId: goals.accountId })
    .from(goals)
    .where(and(eq(goals.householdId, householdId), goalVisibleTo(userId), eq(goals.archived, false)))
    .orderBy(asc(goals.createdAt));
}

export async function goalHasTransfers(goalId: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(transactions)
    .where(eq(transactions.goalId, goalId));
  return (row?.n ?? 0) > 0;
}
