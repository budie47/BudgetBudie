// Estimates for debts and savings goals. These are projections shown to the
// user, never stored, so ordinary floating-point maths is fine here.

import { compareAmounts } from "./money";

/**
 * Months until a debt is paid off at a fixed monthly payment, with interest
 * charged monthly on the remaining balance. Returns null when the payment
 * doesn't even cover the interest.
 */
export function payoffMonths(owed: number, monthlyPayment: number, yearlyRatePercent = 0): number | null {
  if (owed <= 0) return 0;
  if (monthlyPayment <= 0) return null;
  const r = yearlyRatePercent / 100 / 12;
  if (r <= 0) return Math.ceil(owed / monthlyPayment - 1e-9);
  if (monthlyPayment <= owed * r) return null;
  return Math.ceil(-Math.log(1 - (r * owed) / monthlyPayment) / Math.log(1 + r) - 1e-9);
}

export type GoalProjection = {
  remaining: number;
  /** Per month to reach the target by the target date; null without a date. */
  neededPerMonth: number | null;
  /** Months left until the target date, counting the current month. */
  monthsLeft: number | null;
  /** When the goal is reached at the recent pace, as months from now. */
  monthsAtPace: number | null;
  status: "done" | "on_track" | "behind" | "no_date" | "no_target";
};

/**
 * `pace` is the average saved per month recently. A goal is on track when
 * that pace is at least what's needed per month to hit the date.
 */
export function goalProjection(opts: {
  saved: number;
  /** Null for a pot without a target: there's nothing to project. */
  target: number | null;
  pace: number;
  today: string;
  targetDate: string | null;
}): GoalProjection {
  if (opts.target === null) return { remaining: 0, neededPerMonth: null, monthsLeft: null, monthsAtPace: null, status: "no_target" };
  const remaining = Math.max(0, opts.target - opts.saved);
  const monthsAtPace = remaining === 0 ? 0 : opts.pace > 0 ? Math.ceil(remaining / opts.pace - 1e-9) : null;
  if (remaining === 0) return { remaining, neededPerMonth: 0, monthsLeft: 0, monthsAtPace, status: "done" };
  if (!opts.targetDate) return { remaining, neededPerMonth: null, monthsLeft: null, monthsAtPace, status: "no_date" };
  const [ty, tm] = opts.targetDate.split("-").map(Number);
  const [cy, cm] = opts.today.split("-").map(Number);
  const monthsLeft = Math.max(1, (ty - cy) * 12 + (tm - cm) + 1);
  const neededPerMonth = remaining / monthsLeft;
  const status = opts.targetDate < opts.today ? "behind" : opts.pace + 0.005 >= neededPerMonth ? "on_track" : "behind";
  return { remaining, neededPerMonth, monthsLeft, monthsAtPace, status };
}

/**
 * Whether a debt's payment for one month was made. A month is paid once the
 * payments in it reach the minimum (the monthly instalment), or once they
 * clear the debt; anything less is unpaid. Without a minimum, any payment
 * counts. Returns null when nothing was owed going into the month.
 * Amounts are positive strings: `owedAtStart` and `owedAtEnd` are what was
 * owed before and after the month (0 or less when nothing was owed).
 */
export function debtMonthStatus(opts: {
  paid: string;
  minimum: string | null;
  owedAtStart: string;
  owedAtEnd: string;
}): "paid" | "unpaid" | null {
  const anyPaid = compareAmounts(opts.paid, "0") > 0;
  if (!anyPaid) return compareAmounts(opts.owedAtStart, "0") > 0 ? "unpaid" : null;
  if (!opts.minimum || compareAmounts(opts.paid, opts.minimum) >= 0) return "paid";
  return compareAmounts(opts.owedAtEnd, "0") <= 0 ? "paid" : "unpaid";
}
