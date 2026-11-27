import { ArrowRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { GroupedTransactions } from "@/components/transaction-list";
import { requireUser } from "@/lib/auth";
import { accountTypeLabel } from "@/lib/defaults";
import { formatMonth, monthRange, todayIn } from "@/lib/dates";
import { formatMoney, sumAmounts } from "@/lib/money";
import { getAccountsWithBalances, getActivity, getMonthTotals, getSpendingByCategory } from "@/lib/queries";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { user, household } = await requireUser();
  const { welcome } = await searchParams;
  const today = todayIn(household.timezone);
  const month = today.slice(0, 7);
  const { start, end } = monthRange(month);
  const cur = household.baseCurrency;

  const [totals, byCategory, accountRows, recent] = await Promise.all([
    getMonthTotals(household.id, start, end),
    getSpendingByCategory(household.id, start, end),
    getAccountsWithBalances(household.id),
    getActivity(household.id, {}, 8),
  ]);
  const net = sumAmounts([totals.income, `-${totals.expense}`]);
  const totalBalance = sumAmounts(accountRows.filter((a) => a.currency === cur).map((a) => a.balance));
  const maxCategory = byCategory[0]?.total ?? "0";
  const firstName = user.name.split(" ")[0];

  return (
    <>
      <PageHeader eyebrow={`${formatMonth(month)} · ${household.name}`} title={`Hi, ${firstName}`} />

      {welcome && recent.rows.length === 0 ? (
        <div className="card mb-5 flex flex-col gap-3 border-accent bg-accent-soft p-5">
          <h2 className="text-lg font-bold">Your household is ready</h2>
          <p className="text-sm">
            We added starter categories and a Cash wallet. Add your bank accounts and e-wallets, then log your first
            expense.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/accounts/new" className="btn-ghost bg-surface">
              Add an account
            </Link>
            <Link href="/add" className="btn-primary">
              <Plus size={16} aria-hidden="true" /> Add first expense
            </Link>
          </div>
        </div>
      ) : null}

      <section className="card mb-5 grid gap-4 p-5" aria-labelledby="month-heading">
        <h2 id="month-heading" className="sr-only">
          This month
        </h2>
        <div>
          <p className="text-sm text-muted">Spent this month</p>
          <p className="tabular font-display text-4xl font-extrabold tracking-tight">{formatMoney(totals.expense, cur)}</p>
        </div>
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-surface-2 px-3.5 py-2.5">
            <dt className="text-xs font-semibold tracking-wider text-muted uppercase">Income</dt>
            <dd className="tabular font-bold text-accent">{formatMoney(totals.income, cur)}</dd>
          </div>
          <div className="rounded-xl bg-surface-2 px-3.5 py-2.5">
            <dt className="text-xs font-semibold tracking-wider text-muted uppercase">Left over</dt>
            <dd className={`tabular font-bold ${net.startsWith("-") ? "text-bad" : ""}`}>{formatMoney(net, cur)}</dd>
          </div>
        </dl>
        {byCategory.length > 0 ? (
          <div className="flex flex-col gap-2.5 border-t border-line pt-4">
            <h3 className="font-sans text-sm font-bold">Where it went</h3>
            {byCategory.slice(0, 5).map((c) => {
              const pct = Math.max(3, Math.round((Number(c.total) / Number(maxCategory)) * 100));
              return (
                <div key={c.categoryId ?? "none"} className="grid gap-1">
                  <div className="flex justify-between text-sm">
                    <span>{c.name}</span>
                    <span className="tabular text-muted">{formatMoney(c.total, cur)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: c.color }} />
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>

      <section className="card mb-5 p-5" aria-labelledby="accounts-heading">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="accounts-heading" className="text-lg font-bold">
            Accounts
          </h2>
          <Link href="/accounts" className="text-sm font-semibold text-accent">
            Manage
          </Link>
        </div>
        <ul className="flex flex-col divide-y divide-line">
          {accountRows.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{a.name}</span>
                <span className="block text-sm text-muted">{accountTypeLabel(a.type)}</span>
              </span>
              <span className={`tabular font-semibold ${a.balance.startsWith("-") ? "text-bad" : ""}`}>
                {formatMoney(a.balance, a.currency)}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex justify-between border-t border-line pt-3 text-sm">
          <span className="text-muted">Total in {cur}</span>
          <span className="tabular font-bold">{formatMoney(totalBalance, cur)}</span>
        </div>
      </section>

      <section aria-labelledby="recent-heading">
        <div className="mb-2 flex items-baseline justify-between px-2">
          <h2 id="recent-heading" className="text-lg font-bold">
            Recent
          </h2>
          <Link href="/activity" className="inline-flex items-center gap-1 text-sm font-semibold text-accent">
            All activity <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
        {recent.rows.length ? (
          <GroupedTransactions rows={recent.rows} today={today} />
        ) : (
          <p className="card p-5 text-sm text-muted">
            Nothing logged yet. Tap <b className="text-ink">Add</b> to record an expense or income.
          </p>
        )}
      </section>
    </>
  );
}
