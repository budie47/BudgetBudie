import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SavingsToggle } from "@/components/savings-toggle";
import { requireUser } from "@/lib/auth";
import { formatMonth, formatShortMonth, isValidMonth, monthRange, shiftMonth, todayIn } from "@/lib/dates";
import { formatMoney, percentOf, subtractAmounts } from "@/lib/money";
import { getCategoryComparison, getMonthlySeries, getNetWorthSeries, getTopItems, getTopShops } from "@/lib/reports";

export const metadata: Metadata = { title: "Reports" };

/** "+12%" / "−8%" change from `before` to `now`, or null when there's nothing to compare. */
function change(now: string, before: string) {
  const b = Number(before);
  if (b <= 0) return null;
  const pct = Math.round(((Number(now) - b) / b) * 100);
  return pct === 0 ? "same" : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`;
}

function Change({ now, before, goodWhenUp = false, label }: { now: string; before: string; goodWhenUp?: boolean; label: string }) {
  const c = change(now, before);
  if (!c) return null;
  const up = Number(now) > Number(before);
  const good = c === "same" ? null : up === goodWhenUp;
  return (
    <span className={`text-xs font-semibold ${good === null ? "text-muted" : good ? "text-accent" : "text-bad"}`}>
      {c} {label}
    </span>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { user, household } = await requireUser();
  const { month: rawMonth } = await searchParams;
  const today = todayIn(household.timezone);
  const thisMonth = today.slice(0, 7);
  const month = isValidMonth(rawMonth) && rawMonth <= thisMonth ? rawMonth : thisMonth;
  const base = household.baseCurrency;
  const threeMonths = { start: monthRange(shiftMonth(month, -2)).start, end: monthRange(month).end };

  const [series, categories, worth, items, shops] = await Promise.all([
    getMonthlySeries(household.id, user.id, month),
    getCategoryComparison(household.id, user.id, month),
    user.hideSavings ? Promise.resolve([{ month, value: "0.00" }]) : getNetWorthSeries(household.id, user.id, month, today, base),
    getTopItems(household.id, user.id, threeMonths.start, threeMonths.end),
    getTopShops(household.id, user.id, threeMonths.start, threeMonths.end),
  ]);
  const current = series[series.length - 1];
  const previous = series[series.length - 2];
  const maxFlow = Math.max(1, ...series.map((s) => Math.max(Number(s.income), Number(s.expense))));
  const worthNow = worth[worth.length - 1].value;
  const worthStart = worth[0].value;
  const worthMin = Math.min(0, ...worth.map((w) => Number(w.value)));
  const worthMax = Math.max(1, ...worth.map((w) => Number(w.value)));
  const maxCategory = Math.max(1, ...categories.map((c) => Math.max(Number(c.total), Number(c.previous))));
  const empty = series.every((s) => s.income === "0.00" && s.expense === "0.00");

  return (
    <>
      <PageHeader
        eyebrow="Money"
        title="Reports"
        action={
          <a href={`/api/export?from=${monthRange(month).start}&to=${monthRange(month).end}`} className="btn-ghost" download>
            <Download size={16} aria-hidden="true" /> CSV
          </a>
        }
      />
      <div className="mb-5 flex items-center gap-1">
        <Link href={`/reports?month=${shiftMonth(month, -1)}`} className="btn-ghost px-3" aria-label="Previous month">
          ‹
        </Link>
        <span className="min-w-36 text-center font-display text-lg font-bold">{formatMonth(month)}</span>
        {month < thisMonth ? (
          <Link href={`/reports?month=${shiftMonth(month, 1)}`} className="btn-ghost px-3" aria-label="Next month">
            ›
          </Link>
        ) : null}
        {month !== thisMonth ? (
          <Link href="/reports" className="ml-2 text-sm font-semibold text-accent">
            This month
          </Link>
        ) : null}
      </div>

      {empty ? (
        <p className="card p-5 text-sm text-muted">Nothing logged in the last 12 months yet. Reports fill in as you add entries.</p>
      ) : (
        <div className="flex flex-col gap-5">
          <section className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label={`${formatMonth(month)} in total`}>
            {(
              [
                ["Income", current.income, previous.income, true],
                ["Spent", current.expense, previous.expense, false],
                ["Saved", current.saved, previous.saved, true],
                ["Debt paid", current.debtPaid, previous.debtPaid, true],
              ] as const
            ).map(([label, now, before, goodWhenUp]) => (
              <div key={label} className="card flex flex-col gap-0.5 px-4 py-3">
                <span className="text-xs font-semibold tracking-wider text-muted uppercase">{label}</span>
                <span className="tabular font-display text-lg font-bold whitespace-nowrap">{formatMoney(now, base)}</span>
                <Change now={now} before={before} goodWhenUp={goodWhenUp} label="vs last month" />
              </div>
            ))}
          </section>

          <section className="card flex flex-col gap-3 p-5" aria-labelledby="months-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="months-heading" className="font-sans text-base font-bold">
                Month by month
              </h2>
              <span className="flex gap-3 text-xs text-muted">
                <span className="flex items-center gap-1">
                  <span className="size-2.5 rounded-sm bg-accent" aria-hidden="true" /> Income
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2.5 rounded-sm bg-muted" aria-hidden="true" /> Spent
                </span>
              </span>
            </div>
            <div className="flex h-44 items-end gap-1 sm:gap-2" aria-hidden="true">
              {series.map((s) => (
                <Link
                  key={s.month}
                  href={`/reports?month=${s.month}`}
                  title={`${formatMonth(s.month)}: income ${formatMoney(s.income, base)}, spent ${formatMoney(s.expense, base)}`}
                  className={`flex h-full flex-1 flex-col justify-end rounded-md px-0.5 pb-0.5 ${s.month === month ? "bg-surface-2" : "hover:bg-surface-2"}`}
                >
                  <span className="flex h-full items-end justify-center gap-0.5">
                    <span className="w-1/2 max-w-3 rounded-t bg-accent" style={{ height: `${(Number(s.income) / maxFlow) * 100}%` }} />
                    <span className="w-1/2 max-w-3 rounded-t bg-muted" style={{ height: `${(Number(s.expense) / maxFlow) * 100}%` }} />
                  </span>
                </Link>
              ))}
            </div>
            <div className="flex gap-1 sm:gap-2" aria-hidden="true">
              {series.map((s) => (
                <span key={s.month} className={`flex-1 text-center text-[10px] ${s.month === month ? "font-bold text-ink" : "text-muted"}`}>
                  {formatShortMonth(s.month).slice(0, 3)}
                </span>
              ))}
            </div>
            <table className="sr-only">
              <caption>Income and spending for the last 12 months</caption>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Income</th>
                  <th>Spent</th>
                </tr>
              </thead>
              <tbody>
                {series.map((s) => (
                  <tr key={s.month}>
                    <td>{formatMonth(s.month)}</td>
                    <td>{formatMoney(s.income, base)}</td>
                    <td>{formatMoney(s.expense, base)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {categories.length ? (
            <section className="card flex flex-col gap-3 p-5" aria-labelledby="categories-heading">
              <h2 id="categories-heading" className="font-sans text-base font-bold">
                Where it went
              </h2>
              <ul className="flex flex-col gap-3">
                {categories.map((c) => (
                  <li key={c.categoryId ?? "none"} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                        <span className="truncate font-medium">{c.name}</span>
                      </span>
                      <span className="tabular shrink-0 font-semibold">{formatMoney(c.total, base)}</span>
                    </div>
                    <div className="relative h-2 overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full rounded-full" style={{ width: `${(Number(c.total) / maxCategory) * 100}%`, backgroundColor: c.color }} />
                      <div
                        className="absolute top-0 h-full w-0.5 bg-ink/60"
                        style={{ left: `${Math.min(99.5, (Number(c.previous) / maxCategory) * 100)}%` }}
                        title={`Last month ${formatMoney(c.previous, base)}`}
                      />
                    </div>
                    <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                      <span className="tabular">Last month {formatMoney(c.previous, base)}</span>
                      <span className="tabular">3-month average {formatMoney(c.average, base)}</span>
                      <Change now={c.total} before={c.previous} label="" />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">The line on each bar marks last month&apos;s spending.</p>
            </section>
          ) : null}

          {user.hideSavings ? (
            <section className="card flex flex-wrap items-center justify-between gap-3 p-5" aria-labelledby="worth-heading">
              <div>
                <h2 id="worth-heading" className="font-sans text-base font-bold">
                  Net worth
                </h2>
                <p className="text-sm text-muted">Hidden, because you&apos;ve chosen to hide savings and assets.</p>
              </div>
              <SavingsToggle hidden back="/reports" />
            </section>
          ) : (
          <section className="card flex flex-col gap-3 p-5" aria-labelledby="worth-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="worth-heading" className="font-sans text-base font-bold">
                Net worth
              </h2>
              <span className="tabular text-sm">
                <b className="font-display text-lg">{formatMoney(worthNow, base)}</b>{" "}
                {worth.length > 1 ? (
                  <span className={subtractAmounts(worthNow, worthStart).startsWith("-") ? "text-bad" : "text-accent"}>
                    {subtractAmounts(worthNow, worthStart).startsWith("-") ? "−" : "+"}
                    {formatMoney(subtractAmounts(worthNow, worthStart).replace("-", ""), base)} since{" "}
                    {formatShortMonth(worth[0].month)}
                  </span>
                ) : null}
              </span>
            </div>
            <div className="flex h-28 items-end gap-1 sm:gap-2" aria-hidden="true">
              {worth.map((w) => {
                const v = Number(w.value);
                const h = ((v - worthMin) / (worthMax - worthMin || 1)) * 100;
                return (
                  <span
                    key={w.month}
                    title={`${formatMonth(w.month)}: ${formatMoney(w.value, base)}`}
                    className={`flex-1 rounded-t ${v < 0 ? "bg-bad" : w.month === month ? "bg-accent" : "bg-accent/45"}`}
                    style={{ height: `${Math.max(2, h)}%` }}
                  />
                );
              })}
            </div>
            <p className="text-xs text-muted">
              Balances of every account you can see at each month&apos;s end, less what&apos;s owed. Other currencies use that
              month&apos;s rate.
            </p>
          </section>
          )}

          <div className="grid gap-5 md:grid-cols-2">
            <section className="card flex flex-col gap-2 p-5" aria-labelledby="items-heading">
              <h2 id="items-heading" className="font-sans text-base font-bold">
                Most bought <span className="font-normal text-muted">· last 3 months</span>
              </h2>
              {items.length ? (
                <ol className="flex flex-col gap-1.5 text-sm">
                  {items.map((i) => (
                    <li key={`${i.name}-${i.currency}`} className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate">
                        {i.name} <span className="text-muted">× {i.times}</span>
                      </span>
                      <span className="tabular shrink-0">{formatMoney(i.total, i.currency)}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted">Scan receipts to see which items you buy most.</p>
              )}
            </section>
            <section className="card flex flex-col gap-2 p-5" aria-labelledby="shops-heading">
              <h2 id="shops-heading" className="font-sans text-base font-bold">
                Top shops <span className="font-normal text-muted">· last 3 months</span>
              </h2>
              {shops.length ? (
                <ol className="flex flex-col gap-1.5 text-sm">
                  {shops.map((s) => (
                    <li key={s.name} className="flex flex-col gap-0.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate">
                          {s.name} <span className="text-muted">· {s.visits}×</span>
                        </span>
                        <span className="tabular shrink-0">{formatMoney(s.total, base)}</span>
                      </div>
                      <div className="h-1 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-accent/60" style={{ width: `${percentOf(s.total, shops[0].total)}%` }} />
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted">Add a shop name to expenses to see where you spend most.</p>
              )}
            </section>
          </div>
        </div>
      )}
    </>
  );
}
