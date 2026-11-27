import "server-only";
import { and, desc, eq, gte, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { categories, transactions, trips, users } from "@/db/schema";

export function tripVisibleTo(userId: string) {
  return or(eq(trips.ownerId, userId), eq(trips.visibility, "household"))!;
}

export async function getTrips(householdId: string, userId: string) {
  const rows = await db
    .select({
      trip: trips,
      ownerName: users.name,
      // Like shared budgets, a trip's total counts every entry tagged with it.
      spent: sql<string>`coalesce((select sum(t.base_amount) from transactions t where t.trip_id = ${trips.id} and t.type = 'expense'), 0)`,
      entries: sql<number>`(select count(*)::int from transactions t where t.trip_id = ${trips.id})`,
    })
    .from(trips)
    .innerJoin(users, eq(users.id, trips.ownerId))
    .where(and(eq(trips.householdId, householdId), tripVisibleTo(userId)))
    .orderBy(desc(trips.startDate));
  return rows.map((r) => ({ ...r.trip, ownerName: r.ownerName, spent: r.spent, entries: r.entries }));
}

export async function getVisibleTrip(householdId: string, userId: string, id: string) {
  const [row] = await db
    .select()
    .from(trips)
    .where(and(eq(trips.id, id), eq(trips.householdId, householdId), tripVisibleTo(userId)))
    .limit(1);
  return row ?? null;
}

/** The trip happening today, used to fill in the currency and trip on new entries. Your own trip wins over a shared one. */
export async function getActiveTrip(householdId: string, userId: string, today: string) {
  const rows = await db
    .select()
    .from(trips)
    .where(and(eq(trips.householdId, householdId), tripVisibleTo(userId), lte(trips.startDate, today), gte(trips.endDate, today)))
    .orderBy(desc(trips.startDate));
  return rows.find((t) => t.ownerId === userId) ?? rows[0] ?? null;
}

/** Totals for one trip: by category and person in the base currency, and by currency as spent. */
export async function getTripBreakdown(tripId: string) {
  const where = and(eq(transactions.tripId, tripId), eq(transactions.type, "expense"));
  const [byCategory, byCurrency, byPerson] = await Promise.all([
    db
      .select({
        name: sql<string>`coalesce(${categories.name}, 'Uncategorised')`,
        color: sql<string>`coalesce(${categories.color}, '#8A9A93')`,
        total: sql<string>`sum(${transactions.baseAmount})`,
      })
      .from(transactions)
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(where)
      .groupBy(categories.name, categories.color)
      .orderBy(desc(sql`sum(${transactions.baseAmount})`)),
    db
      .select({
        currency: transactions.currency,
        total: sql<string>`sum(${transactions.amount})`,
        base: sql<string>`sum(${transactions.baseAmount})`,
      })
      .from(transactions)
      .where(where)
      .groupBy(transactions.currency)
      .orderBy(desc(sql`sum(${transactions.baseAmount})`)),
    db
      .select({ userId: users.id, name: users.name, total: sql<string>`sum(${transactions.baseAmount})` })
      .from(transactions)
      .innerJoin(users, eq(users.id, transactions.paidBy))
      .where(where)
      .groupBy(users.id, users.name),
  ]);
  return { byCategory, byCurrency, byPerson };
}

export type TripOption = { id: string; name: string; currency: string; startDate: string; endDate: string };

/** Trips an entry can be tagged with: the 30 most recent you can see, plus the one it already has. */
export async function getTripOptions(householdId: string, userId: string, keepId?: string | null): Promise<TripOption[]> {
  const columns = { id: trips.id, name: trips.name, currency: trips.currency, startDate: trips.startDate, endDate: trips.endDate };
  const rows = await db
    .select(columns)
    .from(trips)
    .where(and(eq(trips.householdId, householdId), tripVisibleTo(userId)))
    .orderBy(desc(trips.startDate))
    .limit(30);
  if (keepId && !rows.some((t) => t.id === keepId)) {
    const [kept] = await db.select(columns).from(trips).where(and(eq(trips.id, keepId), eq(trips.householdId, householdId))).limit(1);
    if (kept) rows.push(kept);
  }
  return rows;
}
