import "server-only";
import { and, eq, gt, inArray } from "drizzle-orm";
import { db } from "@/db";
import { transactions } from "@/db/schema";
import { isDebtType } from "./defaults";
import { addDays, daysBetween, dueDates, monthRange, shiftMonth } from "./dates";
import { compareAmounts, percentOf, subtractAmounts, sumAmounts } from "./money";
import { payoffMonths } from "./plan-math";
import { getAccountsWithBalances, type AccountWithBalance } from "./queries";

export type DebtStatus = AccountWithBalance & {
  /** What's owed now, as a positive amount (0 when paid off or in credit). */
  owed: string;
  /** Share of the original amount paid off, when the original amount is known. */
  percentPaid: number | null;
  paidThisMonth: string;
  /** Payment used for the payoff estimate: the monthly instalment, or the recent average. */
  paymentForEstimate: string | null;
  /** "YYYY-MM" the debt should be paid off, or null if it can't be estimated. */
  payoffMonth: string | null;
  /** True when the payment doesn't cover the interest. */
  neverPaidOff: boolean;
  due: { date: string; days: number; paid: boolean } | null;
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
  const threeMonthsAgo = `${shiftMonth(month, -3)}-01`;
  const lastDues = new Map(debts.filter((d) => d.dueDay).map((d) => [d.id, dueDates(today, d.dueDay!).previous]));

  const payments = await db
    .select({
      accountId: transactions.toAccountId,
      occurredOn: transactions.occurredOn,
      amount: transactions.toAmount,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.type, "transfer"),
        inArray(transactions.toAccountId, debts.map((d) => d.id)),
        gt(transactions.occurredOn, addDays(threeMonthsAgo, -1)),
      ),
    );

  return debts.map((d) => {
    const mine = payments.filter((p) => p.accountId === d.id);
    const owed = compareAmounts(d.balance, "0") < 0 ? d.balance.replace("-", "") : "0.00";
    const paidThisMonth = sumAmounts(mine.filter((p) => p.occurredOn >= start).map((p) => p.amount ?? "0"));
    // Recent average over the three full months before this one.
    const recent = mine.filter((p) => p.occurredOn < start).reduce((sum, p) => sum + Number(p.amount ?? 0), 0) / 3;
    const payment = d.monthlyPayment && Number(d.monthlyPayment) > 0 ? Number(d.monthlyPayment) : recent > 0 ? recent : null;

    let payoffMonth: string | null = null;
    let neverPaidOff = false;
    if (Number(owed) === 0) payoffMonth = month;
    else if (payment && d.type === "loan") {
      const months = payoffMonths(Number(owed), payment, Number(d.interestRate ?? 0));
      if (months === null) neverPaidOff = true;
      else payoffMonth = shiftMonth(month, Math.max(0, months - 1));
    }

    let due: DebtStatus["due"] = null;
    if (d.dueDay && Number(owed) > 0) {
      const { next } = dueDates(today, d.dueDay);
      const previous = lastDues.get(d.id)!;
      // Any payment since the last due date counts towards the next one.
      const paid = mine.some((p) => p.occurredOn > previous && p.occurredOn <= next);
      due = { date: next, days: daysBetween(today, next), paid };
    }

    const original = d.originalAmount && Number(d.originalAmount) > 0 ? d.originalAmount : null;
    return {
      ...d,
      owed,
      percentPaid: original ? percentOf(subtractAmounts(original, owed), original) : null,
      paidThisMonth,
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
