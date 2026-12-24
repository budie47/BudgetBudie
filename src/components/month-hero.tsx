import { AlertTriangle } from "lucide-react";
import { formatDayMonth, monthName } from "@/lib/dates";
import { divideAmount, formatAmount, formatMoney } from "@/lib/money";
import type { SpendingPace } from "@/lib/spending-pace";

/** What's left to spend this month, with the running total against the budget. */
export function MonthHero({
  month,
  left,
  spent,
  budget,
  pace,
  currency,
}: {
  month: string;
  left: string;
  spent: string;
  budget: string;
  pace: SpendingPace;
  currency: string;
}) {
  const over = left.startsWith("-");
  const daysLeft = pace.daysInMonth - pace.day + 1;
  const days = daysLeft === 1 ? "day" : "days";
  const whole = (n: number) => formatMoney(Math.round(n).toFixed(2), currency).replace(/\.00$/, "");
  const gap = pace.estimate === null ? 0 : Math.round(Number(budget)) - Math.round(pace.estimate);
  return (
    <section
      aria-labelledby="month-heading"
      className={`flex flex-col gap-4 rounded-[20px] p-5 text-hero-ink ${over ? "bg-hero-over" : "bg-hero"}`}
    >
      <div className="flex flex-col gap-1">
        <h2 id="month-heading" className="flex items-center gap-2 font-sans text-base font-normal text-hero-muted">
          {over ? <AlertTriangle size={18} aria-hidden="true" /> : null}
          {over ? "Over budget in" : "Left to spend in"} {monthName(month, "long")}
        </h2>
        <p className="tabular font-display text-[2.5rem] leading-tight font-semibold tracking-tight sm:text-5xl">
          {formatMoney(left.replace("-", ""), currency)}
        </p>
        <p>
          {over ? (
            `${daysLeft} ${days} left this month`
          ) : (
            <>
              <b className="tabular">{formatMoney(divideAmount(left, daysLeft), currency)} a day</b>{" "}
              {daysLeft === 1 ? "for today, the last day" : `for the next ${daysLeft} days`}
            </>
          )}
        </p>
      </div>
      <PaceChart month={month} spent={spent} budget={budget} pace={pace} currency={currency} />
      <p className="text-[15px] text-hero-muted">
        <b className="tabular whitespace-nowrap text-hero-ink">{formatMoney(spent, currency)}</b> spent of {formatMoney(budget, currency)}.
        {pace.estimate !== null ? (
          <>
            {" "}
            At this rate you&apos;ll finish at about <b className="tabular whitespace-nowrap text-hero-ink">{whole(pace.estimate)}</b>,{" "}
            {gap === 0 ? (
              "right on budget"
            ) : (
              <>
                {gap > 0 ? "under" : "over"} budget by <span className="tabular whitespace-nowrap">{whole(Math.abs(gap))}</span>
              </>
            )}
            .
          </>
        ) : null}
      </p>
    </section>
  );
}

/** Solid line: spent so far. Long dashes: the estimate. Dots: even spending through the month. */
function PaceChart({ month, spent, budget, pace, currency }: { month: string; spent: string; budget: string; pace: SpendingPace; currency: string }) {
  const limit = Math.max(0, Number(budget));
  const soFar = Number(pace.running[pace.day]);
  const top = Math.max(limit, soFar, pace.estimate ?? 0, 1);
  const x = (day: number) => (day / pace.daysInMonth) * 100;
  const y = (amount: number) => 100 - (amount / top) * 100;
  const at = (day: number, amount: number) => `${x(day).toFixed(2)} ${y(amount).toFixed(2)}`;
  const line = pace.running.map((total, day) => `${day ? "L" : "M"}${at(day, Number(total))}`).join("");
  const last = `${month}-${String(pace.daysInMonth).padStart(2, "0")}`;
  // Keep "Today" clear of the dates at both ends.
  const todayAt = x(pace.day);
  const label =
    `Spending so far in ${monthName(month, "long")}: ${formatMoney(spent, currency)} of ${formatMoney(budget, currency)}` +
    (pace.estimate !== null ? `, heading for about ${formatMoney(Math.round(pace.estimate).toFixed(2), currency)}` : "");
  return (
    <div role="img" aria-label={label} className="tabular text-[13px] text-hero-muted">
      <div className="relative mt-5 h-28 lg:h-36">
        {limit > 0 ? (
          <span className="absolute left-0 -translate-y-full pb-0.5 leading-none" style={{ top: `${y(limit)}%` }}>
            Budget {formatAmount(budget).replace(/\.00$/, "")}
          </span>
        ) : null}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none" stroke="currentColor">
          {limit > 0 ? (
            <>
              <path d={`M0 ${y(limit)}H100`} strokeOpacity="0.6" vectorEffect="non-scaling-stroke" />
              <path d={`M${at(0, 0)}L${at(pace.daysInMonth, limit)}`} strokeOpacity="0.6" strokeWidth="1.5" strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />
            </>
          ) : null}
          <path d={`${line}L${at(pace.day, 0)}L0 100Z`} className="fill-hero-ink" fillOpacity="0.12" stroke="none" />
          <path d={line} className="stroke-hero-ink" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {pace.estimate !== null ? (
            <path
              d={`M${at(pace.day, soFar)}L${at(pace.daysInMonth, pace.estimate)}`}
              className="stroke-hero-est"
              strokeWidth="2.5"
              strokeDasharray="6 5"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>
        <span
          className="absolute size-2.5 -translate-1/2 rounded-full bg-hero-ink"
          style={{ left: `${todayAt}%`, top: `${y(soFar)}%` }}
        />
      </div>
      <div className="relative mt-1.5 flex h-5 justify-between">
        <span>{todayAt > 27 ? formatDayMonth(`${month}-01`) : ""}</span>
        <span
          className={`absolute font-semibold text-hero-ink ${todayAt <= 8 ? "" : todayAt >= 92 ? "-translate-x-full" : "-translate-x-1/2"}`}
          style={{ left: `${todayAt}%` }}
        >
          Today
        </span>
        <span>{todayAt < 80 ? formatDayMonth(last) : ""}</span>
      </div>
    </div>
  );
}
