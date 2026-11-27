import "server-only";
import { and, asc, desc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { accounts, categories, transactions, users, type AccountType, type TransactionType } from "@/db/schema";

export type AccountWithBalance = {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  openingBalance: string;
  archived: boolean;
  balance: string;
  transactionCount: number;
};

export async function getAccountsWithBalances(householdId: string, includeArchived = false) {
  const rows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      type: accounts.type,
      currency: accounts.currency,
      openingBalance: accounts.openingBalance,
      archived: accounts.archived,
      balance: sql<string>`${accounts.openingBalance} + coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.amount} else -${transactions.amount} end), 0)`,
      transactionCount: sql<number>`count(${transactions.id})::int`,
    })
    .from(accounts)
    .leftJoin(transactions, eq(transactions.accountId, accounts.id))
    .where(
      includeArchived
        ? eq(accounts.householdId, householdId)
        : and(eq(accounts.householdId, householdId), eq(accounts.archived, false)),
    )
    .groupBy(accounts.id)
    .orderBy(asc(accounts.archived), asc(accounts.createdAt));
  return rows as AccountWithBalance[];
}

export async function getCategories(householdId: string, includeArchived = false) {
  return db
    .select()
    .from(categories)
    .where(
      includeArchived
        ? eq(categories.householdId, householdId)
        : and(eq(categories.householdId, householdId), eq(categories.archived, false)),
    )
    .orderBy(asc(categories.kind), asc(categories.sortOrder), asc(categories.name));
}

export async function getMonthTotals(householdId: string, start: string, end: string) {
  const [row] = await db
    .select({
      income: sql<string>`coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.amount} end), 0)`,
      expense: sql<string>`coalesce(sum(case when ${transactions.type} = 'expense' then ${transactions.amount} end), 0)`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, householdId),
        gte(transactions.occurredOn, start),
        lte(transactions.occurredOn, end),
      ),
    );
  return row;
}

export async function getSpendingByCategory(householdId: string, start: string, end: string) {
  return db
    .select({
      categoryId: transactions.categoryId,
      name: sql<string>`coalesce(${categories.name}, 'Uncategorised')`,
      color: sql<string>`coalesce(${categories.color}, '#8A9A93')`,
      total: sql<string>`sum(${transactions.amount})`,
    })
    .from(transactions)
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .where(
      and(
        eq(transactions.householdId, householdId),
        eq(transactions.type, "expense"),
        gte(transactions.occurredOn, start),
        lte(transactions.occurredOn, end),
      ),
    )
    .groupBy(transactions.categoryId, categories.name, categories.color)
    .orderBy(desc(sql`sum(${transactions.amount})`));
}

export type ActivityFilters = {
  q?: string;
  type?: TransactionType;
  accountId?: string;
  categoryId?: string;
  start?: string;
  end?: string;
};

export type ActivityRow = {
  id: string;
  type: TransactionType;
  amount: string;
  currency: string;
  occurredOn: string;
  merchant: string | null;
  note: string | null;
  accountName: string;
  categoryName: string | null;
  categoryColor: string | null;
  paidByName: string;
};

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function getActivity(householdId: string, filters: ActivityFilters, limit: number) {
  const conditions: SQL[] = [eq(transactions.householdId, householdId)];
  if (filters.type) conditions.push(eq(transactions.type, filters.type));
  if (filters.accountId) conditions.push(eq(transactions.accountId, filters.accountId));
  if (filters.categoryId) conditions.push(eq(transactions.categoryId, filters.categoryId));
  if (filters.start) conditions.push(gte(transactions.occurredOn, filters.start));
  if (filters.end) conditions.push(lte(transactions.occurredOn, filters.end));
  if (filters.q) {
    const pattern = `%${escapeLike(filters.q)}%`;
    conditions.push(
      or(ilike(transactions.merchant, pattern), ilike(transactions.note, pattern), ilike(categories.name, pattern))!,
    );
  }

  const rows = await db
    .select({
      id: transactions.id,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      occurredOn: transactions.occurredOn,
      merchant: transactions.merchant,
      note: transactions.note,
      accountName: accounts.name,
      categoryName: categories.name,
      categoryColor: categories.color,
      paidByName: users.name,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .innerJoin(users, eq(users.id, transactions.paidBy))
    .where(and(...conditions))
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
    .limit(limit + 1);

  return { rows: rows.slice(0, limit) as ActivityRow[], hasMore: rows.length > limit };
}

export async function getTransaction(householdId: string, id: string) {
  const [row] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.householdId, householdId), eq(transactions.id, id)))
    .limit(1);
  return row ?? null;
}

export function isUuid(value: string | undefined): value is string {
  return !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
