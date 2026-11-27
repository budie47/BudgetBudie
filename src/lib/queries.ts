import "server-only";
import { and, asc, desc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  accounts,
  categories,
  transactions,
  users,
  type AccountType,
  type TransactionType,
  type UserRole,
  type Visibility,
} from "@/db/schema";

// ---- Visibility rules -------------------------------------------------------
// An account is visible to its owner, and to everyone once it's shared.
// An entry is visible to whoever added it, to everyone if its account is
// shared, and to everyone if the entry itself is shared.

export function accountVisibleTo(userId: string): SQL {
  return or(eq(accounts.ownerId, userId), eq(accounts.visibility, "household"))!;
}

/** Needs `accounts` joined on the transaction's account. */
export function transactionVisibleTo(userId: string): SQL {
  return or(eq(transactions.createdBy, userId), eq(transactions.visibility, "household"), accountVisibleTo(userId))!;
}

// ---- Members ----------------------------------------------------------------

export type Member = { id: string; name: string; email: string; role: UserRole; disabled: boolean };

export async function getMembers(householdId: string, includeDisabled = false): Promise<Member[]> {
  return db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, disabled: users.disabled })
    .from(users)
    .where(includeDisabled ? eq(users.householdId, householdId) : and(eq(users.householdId, householdId), eq(users.disabled, false)))
    .orderBy(asc(users.createdAt));
}

// ---- Accounts ---------------------------------------------------------------

export type AccountWithBalance = {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  openingBalance: string;
  visibility: Visibility;
  ownerId: string;
  ownerName: string;
  archived: boolean;
  balance: string;
  transactionCount: number;
};

const owners = alias(users, "owners");

export async function getAccountsWithBalances(householdId: string, userId: string, includeArchived = false) {
  const conditions = [eq(accounts.householdId, householdId), accountVisibleTo(userId)];
  if (!includeArchived) conditions.push(eq(accounts.archived, false));
  const rows = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      type: accounts.type,
      currency: accounts.currency,
      openingBalance: accounts.openingBalance,
      visibility: accounts.visibility,
      ownerId: accounts.ownerId,
      ownerName: owners.name,
      archived: accounts.archived,
      balance: sql<string>`${accounts.openingBalance} + coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.amount} else -${transactions.amount} end), 0)`,
      transactionCount: sql<number>`count(${transactions.id})::int`,
    })
    .from(accounts)
    .innerJoin(owners, eq(owners.id, accounts.ownerId))
    .leftJoin(transactions, eq(transactions.accountId, accounts.id))
    .where(and(...conditions))
    .groupBy(accounts.id, owners.name)
    .orderBy(asc(accounts.archived), asc(accounts.createdAt));
  return rows as AccountWithBalance[];
}

export async function getVisibleAccount(householdId: string, userId: string, accountId: string) {
  const [row] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.householdId, householdId), accountVisibleTo(userId)))
    .limit(1);
  return row ?? null;
}

// ---- Categories -------------------------------------------------------------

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

// ---- Totals -----------------------------------------------------------------

export async function getMonthTotals(householdId: string, userId: string, start: string, end: string) {
  const [row] = await db
    .select({
      income: sql<string>`coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.amount} end), 0)`,
      expense: sql<string>`coalesce(sum(case when ${transactions.type} = 'expense' then ${transactions.amount} end), 0)`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        eq(transactions.householdId, householdId),
        transactionVisibleTo(userId),
        gte(transactions.occurredOn, start),
        lte(transactions.occurredOn, end),
      ),
    );
  return row;
}

export async function getSpendingByCategory(householdId: string, userId: string, start: string, end: string) {
  return db
    .select({
      categoryId: transactions.categoryId,
      name: sql<string>`coalesce(${categories.name}, 'Uncategorised')`,
      color: sql<string>`coalesce(${categories.color}, '#8A9A93')`,
      total: sql<string>`sum(${transactions.amount})`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .where(
      and(
        eq(transactions.householdId, householdId),
        transactionVisibleTo(userId),
        eq(transactions.type, "expense"),
        gte(transactions.occurredOn, start),
        lte(transactions.occurredOn, end),
      ),
    )
    .groupBy(transactions.categoryId, categories.name, categories.color)
    .orderBy(desc(sql`sum(${transactions.amount})`));
}

// ---- Activity ---------------------------------------------------------------

export type ActivityFilters = {
  q?: string;
  type?: TransactionType;
  accountId?: string;
  categoryId?: string;
  paidBy?: string;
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
  paidById: string;
  paidByName: string;
  receiptId: string | null;
};

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

const payers = alias(users, "payers");

export async function getActivity(householdId: string, userId: string, filters: ActivityFilters, limit: number) {
  const conditions: SQL[] = [eq(transactions.householdId, householdId), transactionVisibleTo(userId)];
  if (filters.type) conditions.push(eq(transactions.type, filters.type));
  if (filters.accountId) conditions.push(eq(transactions.accountId, filters.accountId));
  if (filters.categoryId) conditions.push(eq(transactions.categoryId, filters.categoryId));
  if (filters.paidBy) conditions.push(eq(transactions.paidBy, filters.paidBy));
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
      // Don't reveal the name of someone else's private account.
      accountName: sql<string>`case when ${accounts.ownerId} = ${userId} or ${accounts.visibility} = 'household' then ${accounts.name} else 'Private account' end`,
      categoryName: categories.name,
      categoryColor: categories.color,
      paidById: transactions.paidBy,
      paidByName: payers.name,
      receiptId: transactions.receiptId,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .innerJoin(payers, eq(payers.id, transactions.paidBy))
    .where(and(...conditions))
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
    .limit(limit + 1);

  return { rows: rows.slice(0, limit) as ActivityRow[], hasMore: rows.length > limit };
}

/** A single entry with what the current user may do with it, or null if they can't see it. */
export async function getTransactionFor(householdId: string, userId: string, id: string) {
  const [row] = await db
    .select({ t: transactions, account: accounts })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(and(eq(transactions.householdId, householdId), eq(transactions.id, id), transactionVisibleTo(userId)))
    .limit(1);
  if (!row) return null;
  const accountVisible = row.account.ownerId === userId || row.account.visibility === "household";
  return { ...row.t, accountVisible, accountName: accountVisible ? row.account.name : "Private account" };
}

/** You can change an entry you added, or any entry in an account you can see. */
export function canEditTransaction(
  t: { createdBy: string; accountVisible: boolean },
  userId: string,
  role: UserRole,
): boolean {
  if (role === "viewer") return false;
  return t.createdBy === userId || t.accountVisible;
}

export function isUuid(value: string | undefined): value is string {
  return !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
