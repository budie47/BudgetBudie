import "server-only";
import { and, asc, desc, eq, gte, ilike, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { subtractAmounts, toFixed2 } from "./money";
import {
  accounts,
  categories,
  goals,
  potMoves,
  transactions,
  trips,
  users,
  type AccountType,
  type DebtKind,
  type TransactionType,
  type UserRole,
  type Visibility,
} from "@/db/schema";

// ---- Visibility rules -------------------------------------------------------
// An account is visible to its owner, and to everyone once it's shared.
// An entry is visible to whoever added it, to everyone if its account is
// shared, and to everyone if the entry itself is shared. A transfer is also
// visible to anyone who can see the account it went into.

export function accountVisibleTo(userId: string): SQL {
  return or(eq(accounts.ownerId, userId), eq(accounts.visibility, "household"))!;
}

/** Needs `accounts` joined on the transaction's account. */
export function transactionVisibleTo(userId: string): SQL {
  return or(
    eq(transactions.createdBy, userId),
    eq(transactions.visibility, "household"),
    accountVisibleTo(userId),
    sql`exists (select 1 from accounts va where va.id = ${transactions.toAccountId} and (va.owner_id = ${userId} or va.visibility = 'household'))`,
  )!;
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
  debtKind: DebtKind | null;
  originalAmount: string | null;
  interestRate: string | null;
  monthlyPayment: string | null;
  dueDay: number | null;
};

const owners = alias(users, "owners");

// An entry changes its account's balance by its amount in the account's
// currency: `amount` when the currencies match, otherwise `base_amount`
// (foreign spending from a base-currency account, like a card used abroad).
// Transfers take `amount` out of one account and put `to_amount` into the other.
const balanceSql = sql<string>`${accounts.openingBalance}
  + coalesce((select sum(case
      when t.type = 'income' then (case when t.currency = ${accounts.currency} then t.amount else t.base_amount end)
      when t.type = 'expense' then -(case when t.currency = ${accounts.currency} then t.amount else t.base_amount end)
      else -t.amount end)
    from transactions t where t.account_id = ${accounts.id}), 0)
  + coalesce((select sum(t.to_amount) from transactions t where t.to_account_id = ${accounts.id}), 0)`;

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
      balance: balanceSql,
      transactionCount: sql<number>`(select count(*)::int from transactions t where t.account_id = ${accounts.id} or t.to_account_id = ${accounts.id})`,
      debtKind: accounts.debtKind,
      originalAmount: accounts.originalAmount,
      interestRate: accounts.interestRate,
      monthlyPayment: accounts.monthlyPayment,
      dueDay: accounts.dueDay,
    })
    .from(accounts)
    .innerJoin(owners, eq(owners.id, accounts.ownerId))
    .where(and(...conditions))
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

const toAccounts = alias(accounts, "to_accounts");

/**
 * Income, spending, saving and debt payments between two dates, in the base
 * currency. Saving is money moved into savings or asset accounts or into a
 * pot (less money taken out); debt paid is money moved into loans and credit
 * cards. Money in a pot that pays a credit card is already spent, so putting
 * it there isn't saving, and moving it there from savings takes from them.
 */
export async function getMonthTotals(householdId: string, userId: string, start: string, end: string) {
  const savingTypes = sql`('savings', 'asset')`;
  const debtTypes = sql`('loan', 'credit_card')`;
  const fromSeen = sql`(${accounts.ownerId} = ${userId} or ${accounts.visibility} = 'household')`;
  const toSeen = sql`(${toAccounts.ownerId} = ${userId} or ${toAccounts.visibility} = 'household')`;
  const goalSeen = sql`(${goals.ownerId} = ${userId} or ${goals.visibility} = 'household')`;
  const cardPot = sql`(${goals.cardAccountId} is not null and ${goalSeen})`;
  const totalsQuery = db
    .select({
      income: sql<string>`coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.baseAmount} end), 0)`,
      expense: sql<string>`coalesce(sum(case when ${transactions.type} = 'expense' then ${transactions.baseAmount} end), 0)`,
      // Money into a savings goal counts too, wherever the goal's money is kept.
      // Accounts and goals you can't see count as ordinary accounts, so the
      // totals don't hint at what someone's private accounts are.
      saved: sql<string>`coalesce(sum(case
        when ${transactions.type} <> 'transfer' then 0
        -- Into a card pot: not saving, and taken from savings if it came from there.
        when ${cardPot} and ${transactions.toAccountId} = ${goals.accountId}
          then (case when ${accounts.type} in ${savingTypes} and ${fromSeen} then -${transactions.baseAmount} else 0 end)
        when ${cardPot} then 0
        when ((${toAccounts.type} in ${savingTypes} and ${toSeen}) or (${transactions.toAccountId} = ${goals.accountId} and ${goalSeen}))
          and not (${accounts.type} in ${savingTypes} and ${fromSeen})
          then ${transactions.baseAmount}
        when ((${accounts.type} in ${savingTypes} and ${fromSeen}) or (${transactions.accountId} = ${goals.accountId} and ${goalSeen}))
          and not (${toAccounts.type} in ${savingTypes} and ${toSeen})
          then -${transactions.baseAmount}
        else 0 end), 0)`,
      debtPaid: sql<string>`coalesce(sum(case
        when ${transactions.type} = 'transfer' and ${toAccounts.type} in ${debtTypes} and ${toSeen}
          and not (${accounts.type} in ${debtTypes} and ${fromSeen})
        then ${transactions.baseAmount} else 0 end), 0)`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(toAccounts, eq(toAccounts.id, transactions.toAccountId))
    .leftJoin(goals, eq(goals.id, transactions.goalId))
    .where(
      and(
        eq(transactions.householdId, householdId),
        transactionVisibleTo(userId),
        gte(transactions.occurredOn, start),
        lte(transactions.occurredOn, end),
      ),
    );
  // Moves between pots only count when they cross into or out of a card pot.
  const fromPot = alias(goals, "from_pot");
  const toPot = alias(goals, "to_pot");
  const potAccount = alias(accounts, "pot_account");
  const movesQuery = db
    .select({
      out: sql<string>`coalesce(sum(
        (case when ${toPot.cardAccountId} is not null and ${fromPot.cardAccountId} is null then 1
              when ${fromPot.cardAccountId} is not null and ${toPot.cardAccountId} is null then -1 else 0 end)
        * round(${potMoves.amount} * coalesce(${transactions.baseAmount} / nullif(case when ${transactions.currency} = ${potAccount.currency} then ${transactions.amount} else ${transactions.baseAmount} end, 0), 1), 2)), 0)`,
    })
    .from(potMoves)
    .leftJoin(fromPot, eq(fromPot.id, potMoves.fromGoalId))
    .leftJoin(toPot, eq(toPot.id, potMoves.toGoalId))
    .innerJoin(potAccount, sql`${potAccount.id} = coalesce(${fromPot.accountId}, ${toPot.accountId})`)
    .leftJoin(transactions, eq(transactions.id, potMoves.transactionId))
    .where(
      and(
        eq(potMoves.householdId, householdId),
        gte(potMoves.occurredOn, start),
        lte(potMoves.occurredOn, end),
        sql`(${potAccount.ownerId} = ${userId} or ${potAccount.visibility} = 'household')`,
        // Money that was never in a pot only counted as saved in a savings account.
        sql`(${potAccount.type} in ${savingTypes} or (${fromPot.id} is not null and ${toPot.id} is not null))`,
        sql`(${fromPot.id} is null or ${fromPot.ownerId} = ${userId} or ${fromPot.visibility} = 'household')`,
        sql`(${toPot.id} is null or ${toPot.ownerId} = ${userId} or ${toPot.visibility} = 'household')`,
      ),
    );
  const [[row], [moves]] = await Promise.all([totalsQuery, movesQuery]);
  return {
    income: toFixed2(row?.income),
    expense: toFixed2(row?.expense),
    saved: subtractAmounts(toFixed2(row?.saved), toFixed2(moves?.out)),
    debtPaid: toFixed2(row?.debtPaid),
  };
}

export async function getSpendingByCategory(householdId: string, userId: string, start: string, end: string) {
  return db
    .select({
      categoryId: transactions.categoryId,
      name: sql<string>`coalesce(${categories.name}, 'Uncategorised')`,
      color: sql<string>`coalesce(${categories.color}, '#8A9A93')`,
      total: sql<string>`sum(${transactions.baseAmount})`,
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
    .orderBy(desc(sql`sum(${transactions.baseAmount})`));
}

// ---- Activity ---------------------------------------------------------------

export type ActivityFilters = {
  q?: string;
  type?: TransactionType;
  /** Matches either side of a transfer. */
  accountId?: string;
  tripId?: string;
  goalId?: string;
  categoryId?: string;
  /** Expenses with no category. */
  uncategorised?: boolean;
  paidBy?: string;
  start?: string;
  end?: string;
};

export type ActivityRow = {
  id: string;
  type: TransactionType;
  amount: string;
  currency: string;
  baseAmount: string;
  occurredOn: string;
  merchant: string | null;
  note: string | null;
  accountName: string;
  accountType: AccountType;
  toAccountId: string | null;
  toAccountName: string | null;
  toAccountType: AccountType | null;
  toAmount: string | null;
  toCurrency: string | null;
  goalName: string | null;
  goalAccountId: string | null;
  tripName: string | null;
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
  if (filters.accountId) {
    conditions.push(or(eq(transactions.accountId, filters.accountId), eq(transactions.toAccountId, filters.accountId))!);
  }
  if (filters.tripId) conditions.push(eq(transactions.tripId, filters.tripId));
  if (filters.goalId) conditions.push(eq(transactions.goalId, filters.goalId));
  if (filters.categoryId) conditions.push(eq(transactions.categoryId, filters.categoryId));
  if (filters.uncategorised) conditions.push(eq(transactions.type, "expense"), isNull(transactions.categoryId));
  if (filters.paidBy) conditions.push(eq(transactions.paidBy, filters.paidBy));
  if (filters.start) conditions.push(gte(transactions.occurredOn, filters.start));
  if (filters.end) conditions.push(lte(transactions.occurredOn, filters.end));
  if (filters.q) {
    const pattern = `%${escapeLike(filters.q)}%`;
    conditions.push(
      or(
        ilike(transactions.merchant, pattern),
        ilike(transactions.note, pattern),
        ilike(categories.name, pattern),
        ilike(trips.name, pattern),
      )!,
    );
  }

  const rows = await db
    .select({
      id: transactions.id,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      baseAmount: transactions.baseAmount,
      occurredOn: transactions.occurredOn,
      merchant: transactions.merchant,
      note: transactions.note,
      // Don't reveal the name of someone else's private account.
      accountName: sql<string>`case when ${accounts.ownerId} = ${userId} or ${accounts.visibility} = 'household' then ${accounts.name} else 'Private account' end`,
      accountType: accounts.type,
      toAccountId: transactions.toAccountId,
      toAccountName: sql<string | null>`case when ${toAccounts.id} is null then null when ${toAccounts.ownerId} = ${userId} or ${toAccounts.visibility} = 'household' then ${toAccounts.name} else 'Private account' end`,
      // Like the name, don't reveal what kind of account someone's private account is.
      toAccountType: sql<AccountType | null>`case when ${toAccounts.ownerId} = ${userId} or ${toAccounts.visibility} = 'household' then ${toAccounts.type} end`,
      toAmount: transactions.toAmount,
      toCurrency: toAccounts.currency,
      // A private goal's name stays private, even when its transfer is visible.
      goalName: sql<string | null>`case when ${goals.ownerId} = ${userId} or ${goals.visibility} = 'household' then ${goals.name} end`,
      goalAccountId: goals.accountId,
      tripName: sql<string | null>`case when ${trips.ownerId} = ${userId} or ${trips.visibility} = 'household' then ${trips.name} end`,
      categoryName: categories.name,
      categoryColor: categories.color,
      paidById: transactions.paidBy,
      paidByName: payers.name,
      receiptId: transactions.receiptId,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(toAccounts, eq(toAccounts.id, transactions.toAccountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(goals, eq(goals.id, transactions.goalId))
    .leftJoin(trips, eq(trips.id, transactions.tripId))
    .innerJoin(payers, eq(payers.id, transactions.paidBy))
    .where(and(...conditions))
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
    .limit(limit + 1);

  return { rows: rows.slice(0, limit) as ActivityRow[], hasMore: rows.length > limit };
}

/** A single entry with what the current user may do with it, or null if they can't see it. */
export async function getTransactionFor(householdId: string, userId: string, id: string) {
  const [row] = await db
    .select({ t: transactions, account: accounts, toAccount: toAccounts })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(toAccounts, eq(toAccounts.id, transactions.toAccountId))
    .where(and(eq(transactions.householdId, householdId), eq(transactions.id, id), transactionVisibleTo(userId)))
    .limit(1);
  if (!row) return null;
  const accountVisible = row.account.ownerId === userId || row.account.visibility === "household";
  const toVisible = !!row.toAccount && (row.toAccount.ownerId === userId || row.toAccount.visibility === "household");
  return {
    ...row.t,
    accountVisible,
    toAccountVisible: toVisible,
    accountName: accountVisible ? row.account.name : "Private account",
    accountCurrency: row.account.currency,
    toAccountName: row.toAccount ? (toVisible ? row.toAccount.name : "Private account") : null,
    toAccountCurrency: row.toAccount?.currency ?? null,
  };
}

/**
 * You can change any entry in an account you can see; for a transfer, you
 * need to see both accounts. An entry you added in an account that has since
 * become private to someone else is read-only, as the form couldn't show it.
 */
export function canEditTransaction(
  t: { accountVisible: boolean; toAccountId: string | null; toAccountVisible: boolean },
  _userId: string,
  role: UserRole,
): boolean {
  if (role === "viewer") return false;
  return t.accountVisible && (!t.toAccountId || t.toAccountVisible);
}

export function isUuid(value: string | undefined): value is string {
  return !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
