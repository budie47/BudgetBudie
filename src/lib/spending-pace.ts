// How this month's budgeted spending is going, day by day, for the chart on
// Home. Totals are exact; the estimate is only shown, never stored.

import { sumAmounts } from "./money";
import { monthRange } from "./dates";

/** Before this day, one big bill would throw the estimate far off. */
const FIRST_ESTIMATE_DAY = 7;

export type SpendingPace = {
  day: number;
  daysInMonth: number;
  /** Running total at the end of each day so far; index 0 is the start of the month. */
  running: string[];
  /** Where spending ends up at the same daily rate, or null when it's too early or too late to say. */
  estimate: number | null;
};

/** `daily` may hold several amounts for a day, and entries dated later this month. */
export function spendingPace(daily: { date: string; total: string }[], today: string): SpendingPace {
  const { end } = monthRange(today.slice(0, 7));
  const daysInMonth = Number(end.slice(8, 10));
  const day = Number(today.slice(8, 10));
  const byDay = new Map<number, string[]>();
  for (const d of daily) {
    const n = Number(d.date.slice(8, 10));
    byDay.set(n, [...(byDay.get(n) ?? []), d.total]);
  }
  const running = ["0.00"];
  for (let n = 1; n <= day; n++) running.push(sumAmounts([running[n - 1], ...(byDay.get(n) ?? [])]));
  const soFar = Number(running[day]);
  // Entries already dated later this month are certain, so never estimate below them.
  const known = Number(sumAmounts(daily.map((d) => d.total)));
  const estimate = day >= FIRST_ESTIMATE_DAY && day < daysInMonth && soFar > 0 ? Math.max((soFar / day) * daysInMonth, known) : null;
  return { day, daysInMonth, running, estimate };
}
