import "server-only";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, lineItems, transactions } from "@/db/schema";
import { monthRange, shiftMonth } from "./dates";
import { getRate } from "./fx";
import { convertAmount, sumAmounts, toFixed2 } from "./money";
import { getAccountsWithBalances, getMonthTotals, getSpendingByCategory, transactionVisibleTo } from "./queries";

/** Income, spending, saving and debt paid for each of the `count` months ending with `endMonth`. */
export async function getMonthlySeries(householdId: string, userId: string, endMonth: string, count = 12) {
  const months = Array.from({ length: count }, (_, i) => shiftMonth(endMonth, i - count + 1));
  const totals = await Promise.all(
    months.map((m) => {
      const { start, end } = monthRange(m);
      return getMonthTotals(householdId, userId, start, end);
    }),
  );
  return months.map((month, i) => ({ month, ...totals[i] }));
}

export type CategoryComparison = {
  categoryId: string | null;
  name: string;
  color: string;
  total: string;
  previous: string;
  /** Average of the three months before this one. */
  average: string;
};

/** Spending by category this month, next to last month and the three-month average before it. */
export async function getCategoryComparison(householdId: string, userId: string, month: string): Promise<CategoryComparison[]> {
  const prev = monthRange(shiftMonth(month, -1));
  const cur = monthRange(month);
  const [now, before, three] = await Promise.all([
    getSpendingByCategory(householdId, userId, cur.start, cur.end),
    getSpendingByCategory(householdId, userId, prev.start, prev.end),
    getSpendingByCategory(householdId, userId, monthRange(shiftMonth(month, -3)).start, prev.end),
  ]);
  const keys = new Map<string, { categoryId: string | null; name: string; color: string }>();
  for (const r of [...now, ...before, ...three]) keys.set(r.categoryId ?? "", { categoryId: r.categoryId, name: r.name, color: r.color });
  const find = (rows: typeof now, id: string | null) => rows.find((r) => r.categoryId === id)?.total ?? "0";
  return [...keys.values()]
    .map((k) => ({
      ...k,
      total: toFixed2(find(now, k.categoryId)),
      previous: toFixed2(find(before, k.categoryId)),
      average: (Number(find(three, k.categoryId)) / 3).toFixed(2),
    }))
    .filter((r) => Number(r.total) > 0 || Number(r.previous) > 0)
    .sort((a, b) => Number(b.total) - Number(a.total) || Number(b.previous) - Number(a.previous));
}

/**
 * Net worth at the end of each month since entries began (up to `count`
 * months), from every account you can see
 * (including archived ones, which may have held money then). Foreign balances
 * use the rate at that month's end.
 */
export async function getNetWorthSeries(householdId: string, userId: string, endMonth: string, today: string, base: string, count = 12) {
  const all = await getAccountsWithBalances(householdId, userId, true);
  const months = Array.from({ length: count }, (_, i) => shiftMonth(endMonth, i - count + 1));
  if (!all.length) return months.map((month) => ({ month, value: "0.00" }));
  const idList = sql`(${sql.join(all.map((a) => sql`${a.id}`), sql`, `)})`;
  const lastDay = monthRange(endMonth).end;

  // Change to each account per month, in the account's own currency.
  const deltas = await db.execute<{ account_id: string; month: string; delta: string }>(sql`
    select account_id, month, sum(delta) as delta from (
      select t.account_id, to_char(t.occurred_on, 'YYYY-MM') as month,
        case when t.type = 'income' then (case when t.currency = a.currency then t.amount else t.base_amount end)
             when t.type = 'expense' then -(case when t.currency = a.currency then t.amount else t.base_amount end)
             else -t.amount end as delta
      from transactions t join accounts a on a.id = t.account_id
      where t.account_id in ${idList}
        and t.occurred_on <= ${lastDay}
      union all
      select t.to_account_id, to_char(t.occurred_on, 'YYYY-MM'), t.to_amount
      from transactions t
      where t.to_account_id in ${idList}
        and t.occurred_on <= ${lastDay}
    ) d group by account_id, month`);

  const currencies = [...new Set(all.map((a) => a.currency).filter((c) => c !== base))];
  const rates = new Map<string, string | null>();
  await Promise.all(
    currencies.flatMap((c) =>
      months.map(async (m) => {
        const day = monthRange(m).end > today ? today : monthRange(m).end;
        rates.set(`${c}:${m}`, (await getRate(householdId, c, base, day))?.rate ?? null);
      }),
    ),
  );

  // Start from the first month with any entries: before that, the balances
  // are just the starting balances typed in, not history.
  const first = deltas.rows.reduce((min, d) => (d.month < min ? d.month : min), endMonth);
  return months.filter((m) => m >= first).map((month) => {
    const values: string[] = [];
    for (const a of all) {
      const balance = sumAmounts([
        a.openingBalance,
        ...deltas.rows.filter((d) => d.account_id === a.id && d.month <= month).map((d) => d.delta),
      ]);
      if (a.currency === base) values.push(balance);
      else {
        const rate = rates.get(`${a.currency}:${month}`);
        if (rate) values.push(convertAmount(balance, rate));
      }
    }
    return { month, value: sumAmounts(values) };
  });
}

/** Items bought most often between two dates, from scanned receipts. */
export async function getTopItems(householdId: string, userId: string, start: string, end: string, limit = 10) {
  return db
    .select({
      name: sql<string>`min(${lineItems.name})`,
      currency: transactions.currency,
      times: sql<number>`count(*)::int`,
      total: sql<string>`sum(${lineItems.amount})`,
    })
    .from(lineItems)
    .innerJoin(transactions, eq(transactions.id, lineItems.transactionId))
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        eq(transactions.householdId, householdId),
        transactionVisibleTo(userId),
        gte(transactions.occurredOn, start),
        lte(transactions.occurredOn, end),
        sql`${lineItems.amount} > 0`,
      ),
    )
    .groupBy(sql`lower(${lineItems.name})`, transactions.currency)
    .orderBy(desc(sql`count(*)`), desc(sql`sum(${lineItems.amount})`))
    .limit(limit);
}

/** Where the most was spent between two dates, in the base currency. */
export async function getTopShops(householdId: string, userId: string, start: string, end: string, limit = 8) {
  return db
    .select({
      name: sql<string>`min(${transactions.merchant})`,
      visits: sql<number>`count(*)::int`,
      total: sql<string>`sum(${transactions.baseAmount})`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .where(
      and(
        eq(transactions.householdId, householdId),
        transactionVisibleTo(userId),
        eq(transactions.type, "expense"),
        sql`${transactions.merchant} is not null and ${transactions.merchant} <> ''`,
        gte(transactions.occurredOn, start),
        lte(transactions.occurredOn, end),
      ),
    )
    .groupBy(sql`lower(${transactions.merchant})`)
    .orderBy(desc(sql`sum(${transactions.baseAmount})`))
    .limit(limit);
}
