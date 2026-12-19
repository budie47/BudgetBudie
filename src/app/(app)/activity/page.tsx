import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AsideNote } from "@/components/aside-note";
import { PageHeader } from "@/components/page-header";
import { GroupedTransactions } from "@/components/transaction-list";
import { requireUser } from "@/lib/auth";
import { formatMonth, isValidMonth, monthRange, shiftMonth, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getAccountsWithBalances, getActivity, getCategories, getMembers, getMonthTotals, isUuid } from "@/lib/queries";

export const metadata: Metadata = { title: "Activity" };

type Params = {
  q?: string;
  type?: string;
  account?: string;
  category?: string;
  person?: string;
  trip?: string;
  month?: string;
  limit?: string;
  saved?: string;
  aside?: string;
  deleted?: string;
};

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { user, household } = await requireUser();
  const params = await searchParams;
  const today = todayIn(household.timezone);
  const q = (params.q ?? "").trim().slice(0, 100);
  const type = params.type === "expense" || params.type === "income" || params.type === "transfer" ? params.type : undefined;
  const tripId = isUuid(params.trip) ? params.trip : undefined;
  const accountId = isUuid(params.account) ? params.account : undefined;
  const categoryId = isUuid(params.category) ? params.category : undefined;
  const uncategorised = params.category === "none";
  const paidBy = isUuid(params.person) ? params.person : undefined;
  // "all" shows every month; otherwise default to the current month.
  const allTime = params.month === "all";
  const month = !allTime && isValidMonth(params.month) ? params.month : today.slice(0, 7);
  const range = allTime ? undefined : monthRange(month);
  const limit = Math.min(Math.max(Number(params.limit) || 50, 50), 1000);

  const [{ rows, hasMore }, accountRows, categoryRows, members, totals] = await Promise.all([
    getActivity(household.id, user.id, { q, type, accountId, categoryId, uncategorised, paidBy, tripId, start: range?.start, end: range?.end }, limit),
    getAccountsWithBalances(household.id, user.id, true),
    getCategories(household.id, true),
    getMembers(household.id, true),
    range ? getMonthTotals(household.id, user.id, range.start, range.end) : Promise.resolve(null),
  ]);
  const family = members.length > 1;

  const baseQuery = (overrides: Record<string, string | undefined>) => {
    const sp = new URLSearchParams();
    const merged = {
      q: q || undefined,
      type,
      account: accountId,
      category: uncategorised ? "none" : categoryId,
      person: paidBy,
      trip: tripId,
      month: allTime ? "all" : month,
      ...overrides,
    };
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
    return `/activity?${sp.toString()}`;
  };
  const filtered = !!(q || type || accountId || categoryId || uncategorised || paidBy || tripId);

  return (
    <>
      <PageHeader title="Activity" />
      {params.saved ? (
        <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
          Saved.
        </p>
      ) : null}
      {isUuid(params.aside) ? <AsideNote householdId={household.id} userId={user.id} entryIds={[params.aside]} /> : null}
      {params.deleted ? (
        <p role="status" className="mb-4 rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm font-medium">
          Entry deleted.
        </p>
      ) : null}

      <div className="mb-4 flex items-center justify-between gap-2">
        {allTime ? (
          <span className="font-display text-lg font-bold">All time</span>
        ) : (
          <div className="flex items-center gap-1">
            <Link href={baseQuery({ month: shiftMonth(month, -1) })} className="btn-ghost px-3" aria-label="Previous month">
              ‹
            </Link>
            <span className="min-w-36 text-center font-display text-lg font-bold">{formatMonth(month)}</span>
            <Link href={baseQuery({ month: shiftMonth(month, 1) })} className="btn-ghost px-3" aria-label="Next month">
              ›
            </Link>
          </div>
        )}
        <Link href={baseQuery({ month: allTime ? today.slice(0, 7) : "all" })} className="text-sm font-semibold text-accent">
          {allTime ? "By month" : "All time"}
        </Link>
      </div>

      {totals ? (
        <dl className="mb-4 grid grid-cols-2 gap-2">
          <div className="card px-4 py-3">
            <dt className="text-xs font-semibold tracking-wider text-muted uppercase">Spent</dt>
            <dd className="tabular font-bold">{formatMoney(totals.expense, household.baseCurrency)}</dd>
          </div>
          <div className="card px-4 py-3">
            <dt className="text-xs font-semibold tracking-wider text-muted uppercase">Income</dt>
            <dd className="tabular font-bold text-accent">{formatMoney(totals.income, household.baseCurrency)}</dd>
          </div>
        </dl>
      ) : null}

      <form method="get" className="mb-5 flex flex-col gap-2" role="search">
        <input type="hidden" name="month" value={allTime ? "all" : month} />
        {tripId ? <input type="hidden" name="trip" value={tripId} /> : null}
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
          <label htmlFor="q" className="sr-only">
            Search
          </label>
          <input id="q" name="q" defaultValue={q} className="input pl-10" placeholder="Search shop, note or category" />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label className="sr-only" htmlFor="f-type">
            Type
          </label>
          <select id="f-type" name="type" defaultValue={type ?? ""} className="input px-2.5 text-sm">
            <option value="">All types</option>
            <option value="expense">Expenses</option>
            <option value="income">Income</option>
            <option value="transfer">Transfers</option>
          </select>
          <label className="sr-only" htmlFor="f-account">
            Account
          </label>
          <select id="f-account" name="account" defaultValue={accountId ?? ""} className="input px-2.5 text-sm">
            <option value="">All accounts</option>
            {accountRows.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="f-category">
            Category
          </label>
          <select id="f-category" name="category" defaultValue={uncategorised ? "none" : (categoryId ?? "")} className="input px-2.5 text-sm">
            <option value="">All categories</option>
            <option value="none">No category</option>
            {categoryRows.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        {family ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Person">
            <label className="sr-only" htmlFor="f-person">
              Person
            </label>
            <select id="f-person" name="person" defaultValue={paidBy ?? ""} className="input max-w-56 px-2.5 text-sm">
              <option value="">Everyone</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id === user.id ? `Me (${m.name})` : m.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div className="flex gap-2">
          <button type="submit" className="btn-primary">
            Apply
          </button>
          {filtered ? (
            <Link
              href={baseQuery({ q: undefined, type: undefined, account: undefined, category: undefined, person: undefined, trip: undefined })}
              className="btn-ghost"
            >
              Clear filters
            </Link>
          ) : null}
        </div>
      </form>

      {rows.length ? (
        <>
          <GroupedTransactions rows={rows} today={today} showPayer={family} baseCurrency={household.baseCurrency} />
          {hasMore ? (
            <div className="mt-6 flex justify-center">
              <Link href={baseQuery({ limit: String(limit + 50) })} className="btn-ghost" scroll={false}>
                Show more
              </Link>
            </div>
          ) : null}
        </>
      ) : (
        <p className="card p-5 text-sm text-muted">
          {filtered ? "Nothing matches these filters." : "Nothing logged for this period yet."}
        </p>
      )}
    </>
  );
}
