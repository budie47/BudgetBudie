import "server-only";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { accounts, goals, potMoves, transactions, users, type Visibility } from "@/db/schema";
import { addDays } from "./dates";
import { percentOf, sumAmounts } from "./money";
import { goalProjection, type GoalProjection } from "./plan-math";
import { cardCover, cardPayReminder, type CardCover } from "./pot-math";
import { getAccountsWithBalances } from "./queries";

/** The credit card a pot pays, and how much of its balance is covered. */
export type PotCard = {
  id: string;
  name: string;
  /** Null when the card is someone else's private account. */
  cover: CardCover | null;
  payDay: number | null;
  linkedAt: Date | null;
  /** When money last left this pot's account, for a payment. */
  lastPaidOn: string | null;
  /** The pay day to remind about today, if any. */
  remind: string | null;
};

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
  /** Whether this person can see the account, and so move money in and out of the pot. */
  accountVisible: boolean;
  currency: string;
  targetAmount: string | null;
  startingAmount: string;
  targetDate: string | null;
  saved: string;
  percent: number | null;
  /** Set when this pot pays a credit card. */
  card: PotCard | null;
  /** Average saved per month over the last 90 days. */
  pace: number;
  projection: GoalProjection;
};

export function goalVisibleTo(userId: string) {
  return or(eq(goals.ownerId, userId), eq(goals.visibility, "household"))!;
}

const cards = alias(accounts, "cards");

/**
 * Pots the user can see, with how much is in each. A pot's total is its
 * starting amount plus transfers tagged with it (into its account adds, out of
 * its account takes away) plus money moved between pots. Like shared budgets,
 * a shared pot counts everyone's transfers but only shows the totals.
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
      accountVisible: sql<boolean>`(${accounts.ownerId} = ${userId} or ${accounts.visibility} = 'household')`,
      currency: accounts.currency,
      targetAmount: goals.targetAmount,
      startingAmount: goals.startingAmount,
      targetDate: goals.targetDate,
      cardId: goals.cardAccountId,
      cardName: cards.name,
      cardPayDay: goals.cardPayDay,
      cardLinkedAt: goals.cardLinkedAt,
    })
    .from(goals)
    .innerJoin(accounts, eq(accounts.id, goals.accountId))
    .leftJoin(cards, eq(cards.id, goals.cardAccountId))
    .innerJoin(users, eq(users.id, goals.ownerId))
    .where(and(...conditions))
    .orderBy(asc(goals.archived), asc(goals.createdAt));
  if (!rows.length) return [];

  const since = addDays(today, -90);
  const ids = rows.map((r) => r.id);
  const flowsQuery = db
    .select({
      goalId: transactions.goalId,
      total: sql<string>`coalesce(sum(case when ${transactions.toAccountId} = ${goals.accountId} then ${transactions.toAmount} when ${transactions.accountId} = ${goals.accountId} then -${transactions.amount} else 0 end), 0)`,
      recent: sql<string>`coalesce(sum(case when ${transactions.occurredOn} < ${since} then 0 when ${transactions.toAccountId} = ${goals.accountId} then ${transactions.toAmount} when ${transactions.accountId} = ${goals.accountId} then -${transactions.amount} else 0 end), 0)`,
      lastOut: sql<string | null>`max(case when ${transactions.accountId} = ${goals.accountId} then ${transactions.occurredOn} end)::text`,
    })
    .from(transactions)
    .innerJoin(goals, eq(goals.id, transactions.goalId))
    .where(and(eq(transactions.type, "transfer"), inArray(transactions.goalId, ids)))
    .groupBy(transactions.goalId);
  const movesQuery = db
    .select({ from: potMoves.fromGoalId, to: potMoves.toGoalId, amount: potMoves.amount, occurredOn: potMoves.occurredOn })
    .from(potMoves)
    .where(and(eq(potMoves.householdId, householdId), or(inArray(potMoves.fromGoalId, ids), inArray(potMoves.toGoalId, ids))));
  const [flows, moves, visibleAccounts] = await Promise.all([
    flowsQuery,
    movesQuery,
    rows.some((r) => r.cardId) ? getAccountsWithBalances(householdId, userId, true) : Promise.resolve([]),
  ]);

  return rows.map(({ cardId, cardName, cardPayDay, cardLinkedAt, ...g }) => {
    const flow = flows.find((f) => f.goalId === g.id);
    const moved = moves
      .filter((m) => m.from === g.id || m.to === g.id)
      .map((m) => ({ amount: m.to === g.id ? m.amount : `-${m.amount}`, recent: m.occurredOn >= since }));
    const saved = sumAmounts([g.startingAmount, flow?.total ?? "0", ...moved.map((m) => m.amount)]);
    const recent = Number(flow?.recent ?? 0) + moved.filter((m) => m.recent).reduce((a, m) => a + Number(m.amount), 0);
    const pace = Math.max(0, recent / 3);
    let card: PotCard | null = null;
    if (cardId) {
      const account = visibleAccounts.find((a) => a.id === cardId);
      const cover = account ? cardCover(account.balance, saved) : null;
      const lastPaidOn = flow?.lastOut ?? null;
      card = {
        id: cardId,
        name: account ? (cardName ?? account.name) : "a private card",
        cover,
        payDay: cardPayDay,
        linkedAt: cardLinkedAt,
        lastPaidOn,
        remind: cover
          ? cardPayReminder({
              today,
              payDay: cardPayDay,
              lastPaidOn,
              linkedOn: cardLinkedAt ? cardLinkedAt.toISOString().slice(0, 10) : null,
              payable: cover.payable,
            })
          : null,
      };
    }
    return {
      ...g,
      saved,
      percent: g.targetAmount === null ? null : percentOf(saved, g.targetAmount),
      card,
      pace,
      projection: goalProjection({
        saved: Number(saved),
        target: g.targetAmount === null ? null : Number(g.targetAmount),
        pace,
        today,
        targetDate: g.targetDate,
      }),
    } satisfies GoalStatus;
  });
}

/** Pots the user can tag a transfer with: active, visible, and kept in one of the transfer's accounts. */
export async function getGoalOptions(householdId: string, userId: string) {
  return db
    .select({ id: goals.id, name: goals.name, accountId: goals.accountId })
    .from(goals)
    .where(and(eq(goals.householdId, householdId), goalVisibleTo(userId), eq(goals.archived, false)))
    .orderBy(asc(goals.createdAt));
}

/** Whether money has moved in or out of a pot, by transfer or between pots. */
export async function goalHasMoney(goalId: string) {
  const [[t], [m]] = await Promise.all([
    db.select({ id: transactions.id }).from(transactions).where(eq(transactions.goalId, goalId)).limit(1),
    db
      .select({ id: potMoves.id })
      .from(potMoves)
      .where(or(eq(potMoves.fromGoalId, goalId), eq(potMoves.toGoalId, goalId)))
      .limit(1),
  ]);
  return !!t || !!m;
}
