import "server-only";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { accounts, transactions } from "@/db/schema";
import { isDebtType } from "./defaults";
import { daysBetween, dueDates, monthRange, shiftMonth } from "./dates";
import { compareAmounts, percentOf, subtractAmounts, sumAmounts } from "./money";
import { debtMonthStatus, payoffMonths } from "./plan-math";
import { getAccountsWithBalances, type AccountWithBalance } from "./queries";

/** How many months of payment history each debt carries. */
const HISTORY_MONTHS = 12;

export type DebtMonth = {
  /** "YYYY-MM" */
  month: string;
  /** Payments made in the month, in the debt's currency. */
  paid: string;
  /** Owed at the end of the month (0 when nothing was owed). */
  owedAtEnd: string;
  /** Null when nothing was due: before the debt was tracked, or nothing was owed. */
  status: "paid" | "unpaid" | null;
};

export type DebtStatus = AccountWithBalance & {
  /** What's owed now, as a positive amount (0 when paid off or in credit). */
  owed: string;
  /** Share of the original amount paid off, when the original amount is known. */
  percentPaid: number | null;
  paidThisMonth: string;
  /** The monthly instalment or minimum payment a month needs to count as paid. */
  minimum: string | null;
  /** The last 12 months, oldest first; the last one is this month. */
  months: DebtMonth[];
  /** Instalments left at the current payment, for loans. */
  paymentsLeft: number | null;
  /** Payment used for the payoff estimate: the monthly instalment, or the recent average. */
  paymentForEstimate: string | null;
  /** "YYYY-MM" the debt should be paid off, or null if it can't be estimated. */
  payoffMonth: string | null;
  /** True when the payment doesn't cover the interest. */
  neverPaidOff: boolean;
  /** `paid` once payments since the last due date reach the minimum. */
  due: { date: string; days: number; paid: boolean; paidSoFar: string } | null;
};

/**
 * Loans and credit cards the user can see, with payments, due dates and an
 * estimated payoff date. Payments are transfers into the debt's account.
 */
export async function getDebts(householdId: string, userId: string, today: string): Promise<DebtStatus[]> {
  const debts = (await getAccountsWithBalances(householdId, userId)).filter((a) => isDebtType(a.type));
  if (!debts.length) return [];
  const month = today.slice(0, 7);
  const { start } = monthRange(month);
  const history = Array.from({ length: HISTORY_MONTHS }, (_, i) => shiftMonth(month, i - HISTORY_MONTHS + 1));
  const since = `${history[0]}-01`;
  const ids = debts.map((d) => d.id);
  const idList = sql`(${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`;
  const lastDues = new Map(debts.filter((d) => d.dueDay).map((d) => [d.id, dueDates(today, d.dueDay!).previous]));

  const [payments, deltas, created] = await Promise.all([
    db
      .select({
        accountId: transactions.toAccountId,
        occurredOn: transactions.occurredOn,
        amount: transactions.toAmount,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "transfer"),
          inArray(transactions.toAccountId, ids),
          gte(transactions.occurredOn, since),
        ),
      ),
    // Change to each debt's balance per month since the history starts
    // (spending on a card makes it more negative, payments less), used to work
    // back from today's balance to what was owed at each month's end.
    db.execute<{ account_id: string; month: string; delta: string }>(sql`
      select account_id, month, sum(delta) as delta from (
        select t.account_id, to_char(t.occurred_on, 'YYYY-MM') as month,
          case when t.type = 'income' then (case when t.currency = a.currency then t.amount else t.base_amount end)
               when t.type = 'expense' then -(case when t.currency = a.currency then t.amount else t.base_amount end)
               else -t.amount end as delta
        from transactions t join accounts a on a.id = t.account_id
        where t.account_id in ${idList} and t.occurred_on >= ${since}
        union all
        select t.to_account_id, to_char(t.occurred_on, 'YYYY-MM'), t.to_amount
        from transactions t
        where t.to_account_id in ${idList} and t.occurred_on >= ${since}
      ) d group by account_id, month`),
    db.select({ id: accounts.id, createdAt: accounts.createdAt }).from(accounts).where(inArray(accounts.id, ids)),
  ]);

  return debts.map((d) => {
    const mine = payments.filter((p) => p.accountId === d.id);
    const owed = compareAmounts(d.balance, "0") < 0 ? d.balance.replace("-", "") : "0.00";
    const paidThisMonth = sumAmounts(mine.filter((p) => p.occurredOn >= start).map((p) => p.amount ?? "0"));
    // Recent average over the three full months before this one.
    const threeMonthsAgo = `${shiftMonth(month, -3)}-01`;
    const recent = mine.filter((p) => p.occurredOn >= threeMonthsAgo && p.occurredOn < start).reduce((sum, p) => sum + Number(p.amount ?? 0), 0) / 3;
    const minimum = d.monthlyPayment && Number(d.monthlyPayment) > 0 ? d.monthlyPayment : null;
    const payment = minimum ? Number(minimum) : recent > 0 ? recent : null;

    let payoffMonth: string | null = null;
    let paymentsLeft: number | null = null;
    let neverPaidOff = false;
    if (Number(owed) === 0) payoffMonth = month;
    else if (payment && d.type === "loan") {
      paymentsLeft = payoffMonths(Number(owed), payment, Number(d.interestRate ?? 0));
      if (paymentsLeft === null) neverPaidOff = true;
      else payoffMonth = shiftMonth(month, Math.max(0, paymentsLeft - 1));
    }

    // Walk back from today's balance, newest month first. Entries dated after
    // this month (planned ahead) are already in the balance, so undo them first.
    const myDeltas = deltas.rows.filter((r) => r.account_id === d.id);
    let balance = subtractAmounts(d.balance, sumAmounts(myDeltas.filter((r) => r.month > month).map((r) => r.delta)));
    const owedOf = (b: string) => (compareAmounts(b, "0") < 0 ? subtractAmounts("0", b) : "0.00");
    // Before the month the debt was added, a month without payments wasn't tracked.
    const addedMonth = created.find((c) => c.id === d.id)!.createdAt.toISOString().slice(0, 7);
    const months: DebtMonth[] = [];
    for (const m of [...history].reverse()) {
      const end = balance;
      balance = subtractAmounts(end, myDeltas.find((r) => r.month === m)?.delta ?? "0");
      const paid = sumAmounts(mine.filter((p) => p.occurredOn.startsWith(m)).map((p) => p.amount ?? "0"));
      const untracked = m <= addedMonth && m !== month && compareAmounts(paid, "0") === 0;
      months.unshift({
        month: m,
        paid,
        owedAtEnd: owedOf(end),
        status: untracked ? null : debtMonthStatus({ paid, minimum, owedAtStart: owedOf(balance), owedAtEnd: owedOf(end) }),
      });
    }

    let due: DebtStatus["due"] = null;
    if (d.dueDay && Number(owed) > 0) {
      const { next } = dueDates(today, d.dueDay);
      const previous = lastDues.get(d.id)!;
      // Payments since the last due date count towards the next one, and it's
      // paid once they reach the minimum.
      const window = mine.filter((p) => p.occurredOn > previous && p.occurredOn <= next);
      const paidSoFar = sumAmounts(window.map((p) => p.amount ?? "0"));
      const paid = window.length > 0 && (!minimum || compareAmounts(paidSoFar, minimum) >= 0);
      due = { date: next, days: daysBetween(today, next), paid, paidSoFar };
    }

    const original = d.originalAmount && Number(d.originalAmount) > 0 ? d.originalAmount : null;
    return {
      ...d,
      owed,
      percentPaid: original ? percentOf(subtractAmounts(original, owed), original) : null,
      paidThisMonth,
      minimum,
      months,
      paymentsLeft,
      paymentForEstimate: payment ? payment.toFixed(2) : null,
      payoffMonth,
      neverPaidOff,
      due,
    };
  });
}

/** Debts due within a week and not yet paid, for reminders on Home. */
export function dueSoon(debts: DebtStatus[]) {
  return debts
    .filter((d) => d.due && !d.due.paid && d.due.days <= 7)
    .sort((a, b) => a.due!.days - b.due!.days);
}
