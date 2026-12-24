import "server-only";
import { and, asc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { budgets, categories, transactions, users, type Visibility } from "@/db/schema";
import { monthRange, monthsBetween } from "./dates";
import { compareAmounts, percentOf, subtractAmounts, sumAmounts } from "./money";

export type BudgetStatus = {
  id: string;
  categoryId: string;
  categoryName: string;
  color: string;
  ownerId: string;
  ownerName: string;
  visibility: Visibility;
  rollover: boolean;
  startMonth: string;
  /** The monthly limit. */
  amount: string;
  /** Leftover (or overspending, negative) carried from earlier months. */
  carried: string;
  /** amount + carried */
  available: string;
  spent: string;
  /** available - spent; negative when over. */
  left: string;
  percent: number;
  state: "ok" | "near" | "over";
  /** For shared budgets: spending per person. */
  byPerson: { userId: string; name: string; spent: string }[];
};

/**
 * Budgets the user can see, with spending for `month` ("YYYY-MM").
 *
 * A shared budget counts every member's spending in its category; the
 * entries themselves stay private, only totals are shown. A private budget
 * counts only its owner's spending.
 */
export async function getBudgetStatuses(householdId: string, userId: string, month: string): Promise<BudgetStatus[]> {
  const monthStart = `${month}-01`;
  const rows = await db
    .select({
      id: budgets.id,
      categoryId: budgets.categoryId,
      categoryName: categories.name,
      color: categories.color,
      ownerId: budgets.ownerId,
      ownerName: users.name,
      visibility: budgets.visibility,
      rollover: budgets.rollover,
      startMonth: budgets.startMonth,
      amount: budgets.amount,
    })
    .from(budgets)
    .innerJoin(categories, eq(categories.id, budgets.categoryId))
    .innerJoin(users, eq(users.id, budgets.ownerId))
    .where(
      and(
        eq(budgets.householdId, householdId),
        eq(budgets.archived, false),
        lte(budgets.startMonth, monthStart),
        or(eq(budgets.ownerId, userId), eq(budgets.visibility, "household")),
      ),
    )
    .orderBy(asc(categories.sortOrder), asc(categories.name));
  if (!rows.length) return [];

  // One query for all spending these budgets need: by category, payer and month.
  const earliest = rows.reduce((min, r) => (r.rollover && r.startMonth < min ? r.startMonth : min), monthStart);
  const { end } = monthRange(month);
  const spending = await db
    .select({
      categoryId: transactions.categoryId,
      paidBy: transactions.paidBy,
      payerName: users.name,
      month: sql<string>`to_char(${transactions.occurredOn}, 'YYYY-MM')`,
      total: sql<string>`sum(${transactions.baseAmount})`,
    })
    .from(transactions)
    .innerJoin(users, eq(users.id, transactions.paidBy))
    .where(
      and(
        eq(transactions.householdId, householdId),
        eq(transactions.type, "expense"),
        inArray(
          transactions.categoryId,
          rows.map((r) => r.categoryId),
        ),
        gte(transactions.occurredOn, earliest),
        lte(transactions.occurredOn, end),
      ),
    )
    .groupBy(transactions.categoryId, transactions.paidBy, users.name, sql`to_char(${transactions.occurredOn}, 'YYYY-MM')`);

  return rows.map((b) => {
    const relevant = spending.filter(
      (s) => s.categoryId === b.categoryId && (b.visibility === "household" || s.paidBy === b.ownerId),
    );
    const thisMonth = relevant.filter((s) => s.month === month);
    const spent = sumAmounts(thisMonth.map((s) => s.total));

    let carried = "0.00";
    if (b.rollover) {
      const pastMonths = monthsBetween(b.startMonth, month);
      const pastSpent = sumAmounts(relevant.filter((s) => s.month < month).map((s) => s.total));
      const pastBudget = sumAmounts(Array.from({ length: pastMonths }, () => b.amount));
      carried = subtractAmounts(pastBudget, pastSpent);
    }
    const available = sumAmounts([b.amount, carried]);
    const left = subtractAmounts(available, spent);
    const percent = percentOf(spent, available);
    const state = compareAmounts(left, "0") < 0 ? "over" : percent >= 80 ? "near" : "ok";

    const people = new Map<string, { userId: string; name: string; spent: string[] }>();
    for (const s of thisMonth) {
      const p = people.get(s.paidBy) ?? { userId: s.paidBy, name: s.payerName, spent: [] };
      p.spent.push(s.total);
      people.set(s.paidBy, p);
    }

    return {
      ...b,
      carried,
      available,
      spent,
      left,
      percent,
      state,
      byPerson: [...people.values()].map((p) => ({ userId: p.userId, name: p.name, spent: sumAmounts(p.spent) })),
    } satisfies BudgetStatus;
  });
}

/**
 * Day-by-day spending behind these budgets in `month`, counted the same way
 * as `spent`, so the days add up to the budgets' total. An expense that counts
 * towards two budgets is listed twice, as it is in that total.
 */
export async function getDailyBudgetSpending(
  householdId: string,
  rows: Pick<BudgetStatus, "categoryId" | "visibility" | "ownerId">[],
  month: string,
): Promise<{ date: string; total: string }[]> {
  if (!rows.length) return [];
  const { start, end } = monthRange(month);
  const spending = await db
    .select({
      categoryId: transactions.categoryId,
      paidBy: transactions.paidBy,
      date: transactions.occurredOn,
      total: sql<string>`sum(${transactions.baseAmount})`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, householdId),
        eq(transactions.type, "expense"),
        inArray(
          transactions.categoryId,
          rows.map((r) => r.categoryId),
        ),
        gte(transactions.occurredOn, start),
        lte(transactions.occurredOn, end),
      ),
    )
    .groupBy(transactions.categoryId, transactions.paidBy, transactions.occurredOn);
  return rows.flatMap((b) =>
    spending
      .filter((s) => s.categoryId === b.categoryId && (b.visibility === "household" || s.paidBy === b.ownerId))
      .map((s) => ({ date: s.date, total: s.total })),
  );
}
