import { and, eq, inArray, sql } from "drizzle-orm";
import { AlertTriangle, ArrowRight, CalendarClock, CreditCard, Plane, Plus, ScanLine, Tags } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { receipts } from "@/db/schema";
import { PrioritiesCard } from "@/components/advice";
import { Avatar } from "@/components/avatar";
import { BudgetRow } from "@/components/budget-row";
import { PageHeader } from "@/components/page-header";
import { GroupedTransactions } from "@/components/transaction-list";
import { countUncategorised, getAdvice } from "@/lib/advisor";
import { canWrite, requireUser } from "@/lib/auth";
import { getBudgetStatuses } from "@/lib/budgets";
import { getDebts, dueSoon } from "@/lib/debts";
import { getGoals } from "@/lib/goals";
import { accountTypeLabel, isSavingsType } from "@/lib/defaults";
import { HiddenAmount, SavingsToggle } from "@/components/savings-toggle";
import { daysLeftInMonth, formatDayMonth, formatMonth, monthRange, todayIn } from "@/lib/dates";
import { divideAmount, formatMoney, percentOf, subtractAmounts, sumAmounts } from "@/lib/money";
import { getAccountsWithBalances, getActivity, getMembers, getMonthTotals } from "@/lib/queries";
import { getActiveTrip, getTripBreakdown } from "@/lib/trips";
import { getBills } from "@/lib/recurring";
import { BillRow } from "@/components/bill-row";
import { SubmitButton } from "@/components/form-bits";
import { markRecurringPaid, skipRecurringOnce } from "./recurring/actions";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { user, household } = await requireUser();
  const { welcome } = await searchParams;
  const today = todayIn(household.timezone);
  const month = today.slice(0, 7);
  const { start, end } = monthRange(month);
  const cur = household.baseCurrency;

  const [totals, budgetRows, accountRows, recent, members, receiptCounts, debts, trip, bills, pots] = await Promise.all([
    getMonthTotals(household.id, user.id, start, end),
    getBudgetStatuses(household.id, user.id, month),
    getAccountsWithBalances(household.id, user.id),
    getActivity(household.id, user.id, {}, 6),
    getMembers(household.id),
    db
      .select({ status: receipts.status, n: sql<number>`count(*)::int` })
      .from(receipts)
      .where(and(eq(receipts.uploadedBy, user.id), inArray(receipts.status, ["queued", "reading", "ready", "failed"])))
      .groupBy(receipts.status),
    getDebts(household.id, user.id, today),
    getActiveTrip(household.id, user.id, today),
    getBills(household.id, user.id, today, cur),
    getGoals(household.id, user.id, today),
  ]);
  // Cards to pay from their pot, from the pay day until it's done.
  const cardsToPay = pots.filter((p) => p.ownerId === user.id && p.card?.remind && p.accountVisible);
  // Your own bills that need marking paid. Debts with a repeating payment set
  // up are reminded through the bill instead.
  const billsDue = bills.filter((b) => b.active && !b.autoAdd && b.ownerId === user.id && b.dueIn <= 7);
  const coveredDebts = new Set(bills.filter((b) => b.active && b.type === "transfer" && b.toAccountId).map((b) => b.toAccountId));
  const reminders = dueSoon(debts).filter((d) => !coveredDebts.has(d.id) && !cardsToPay.some((p) => p.card!.id === d.id));
  const [advice, uncategorised] = await Promise.all([
    getAdvice({ user, household, today }, { accounts: accountRows, bills, debts }),
    countUncategorised(household.id, user.id, today),
  ]);
  const tripSpent = trip ? sumAmounts((await getTripBreakdown(trip.id)).byCategory.map((c) => c.total)) : null;
  const toReview = receiptCounts.filter((c) => c.status === "ready" || c.status === "failed").reduce((a, c) => a + c.n, 0);
  const reading = receiptCounts.filter((c) => c.status === "queued" || c.status === "reading").reduce((a, c) => a + c.n, 0);

  const budgetTotal = sumAmounts(budgetRows.map((b) => b.available));
  const budgetSpent = sumAmounts(budgetRows.map((b) => b.spent));
  const left = subtractAmounts(budgetTotal, budgetSpent);
  const over = left.startsWith("-");
  const pct = percentOf(budgetSpent, budgetTotal);
  const days = daysLeftInMonth(today);
  const alerts = budgetRows.filter((b) => b.state !== "ok").sort((a, b) => b.percent - a.percent);
  const net = subtractAmounts(totals.income, totals.expense);
  const everyday = accountRows.filter((a) => a.type !== "loan");
  // With savings hidden, their balances are masked and left out of the total.
  const hideSavings = user.hideSavings;
  const totalBalance = sumAmounts(
    everyday.filter((a) => a.currency === cur && !(hideSavings && isSavingsType(a.type))).map((a) => a.balance),
  );
  const firstName = user.name.split(" ")[0];
  const writer = canWrite(user);

  return (
    <>
      <PageHeader
        eyebrow={`${formatMonth(month)} · ${household.name}`}
        title={`Hi, ${firstName}`}
        action={
          members.length > 1 ? (
            <Link href="/settings/family" className="flex -space-x-2" aria-label="Family members">
              {members.slice(0, 4).map((m) => (
                <Avatar key={m.id} name={m.name} id={m.id} size={32} ring />
              ))}
            </Link>
          ) : null
        }
      />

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

      {toReview || reading ? (
        <Link
          href="/receipts"
          className="mb-5 flex items-center gap-3 rounded-xl bg-info-soft px-4 py-3 text-sm font-semibold text-info transition hover:brightness-95"
        >
          <ScanLine size={18} aria-hidden="true" />
          <span className="flex-1">
            {toReview ? `${toReview} receipt${toReview === 1 ? "" : "s"} ready to review` : ""}
            {toReview && reading ? " · " : ""}
            {reading ? `${reading} being read` : ""}
          </span>
          <span>Review ›</span>
        </Link>
      ) : null}

      {uncategorised ? (
        <Link
          href="/activity?category=none&month=all"
          className="mb-5 flex items-center gap-3 rounded-xl bg-surface-2 px-4 py-3 text-sm font-semibold transition hover:brightness-95"
        >
          <Tags size={18} aria-hidden="true" />
          <span className="flex-1">
            {uncategorised} {uncategorised === 1 ? "expense needs" : "expenses need"} a category (last 30 days). Categories make the advice
            more accurate.
          </span>
          <span className="text-accent">Sort ›</span>
        </Link>
      ) : null}

      {trip ? (
        <Link
          href={`/trips/${trip.id}`}
          className="mb-5 flex items-center gap-3 rounded-xl bg-info-soft px-4 py-3 text-sm text-info transition hover:brightness-95"
        >
          <Plane size={18} aria-hidden="true" />
          <span className="flex-1">
            <b>{trip.name}</b> · {formatMoney(tripSpent, cur)} spent
            {trip.budget ? ` of ${formatMoney(trip.budget, cur)}` : ""}. New expenses start in {trip.currency}.
          </span>
          <span className="font-semibold">Trip ›</span>
        </Link>
      ) : null}

      {cardsToPay.length ? (
        <ul className="mb-5 flex flex-col gap-2" aria-label="Cards to pay">
          {cardsToPay.map((p) => (
            <li key={p.id}>
              <Link
                href={
                  writer
                    ? `/add?type=transfer&goal=${p.id}&account=${p.accountId}&to=${p.card!.id}&amount=${p.card!.cover!.payable}&return=${encodeURIComponent(`/goals/${p.id}`)}`
                    : `/goals/${p.id}`
                }
                className="flex items-start gap-3 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn transition hover:brightness-95"
              >
                <CreditCard size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span className="flex-1">
                  Time to pay <b>{p.card!.name}</b>: {formatMoney(p.card!.cover!.payable, p.currency)} is ready in {p.name}
                  {Number(p.card!.cover!.short) > 0 ? `, ${formatMoney(p.card!.cover!.short, p.currency)} isn't covered` : ""}.
                </span>
                {writer ? <span className="font-semibold">Pay ›</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {reminders.length ? (
        <ul className="mb-5 flex flex-col gap-2" aria-label="Payments due">
          {reminders.map((d) => (
            <li key={d.id}>
              <Link
                href={writer ? `/add?type=transfer&to=${d.id}&return=%2Fdebts` : "/debts"}
                className={`flex items-start gap-3 rounded-xl px-4 py-3 text-sm transition hover:brightness-95 ${
                  d.due!.days <= 3 ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"
                }`}
              >
                <CalendarClock size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span className="flex-1">
                  <b>{d.name}</b>{" "}
                  {d.due!.days === 0 ? "is due today" : d.due!.days === 1 ? "is due tomorrow" : `is due in ${d.due!.days} days`} (
                  {formatDayMonth(d.due!.date)})
                  {d.monthlyPayment ? `: ${formatMoney(d.monthlyPayment, d.currency)}` : ""}.
                </span>
                {writer ? <span className="font-semibold">Pay ›</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {billsDue.length ? (
        <section className="card mb-5 p-2" aria-labelledby="bills-heading">
          <div className="flex items-baseline justify-between px-2 pt-2">
            <h2 id="bills-heading" className="font-sans text-sm font-bold">
              Bills due
            </h2>
            <Link href="/recurring" className="text-sm font-semibold text-accent">
              All bills
            </Link>
          </div>
          <ul className="flex flex-col divide-y divide-line">
            {billsDue.map((b) => (
              <li key={b.id} className="flex flex-col gap-1 py-1">
                <BillRow b={b} />
                {writer ? (
                  <div className="flex flex-wrap gap-2 px-2 pb-2">
                    <form action={markRecurringPaid}>
                      <input type="hidden" name="id" value={b.id} />
                      <input type="hidden" name="back" value="/" />
                      <SubmitButton className="btn-primary py-1.5 text-sm" pendingText="Adding…">
                        Mark paid
                      </SubmitButton>
                    </form>
                    <form action={skipRecurringOnce}>
                      <input type="hidden" name="id" value={b.id} />
                      <input type="hidden" name="back" value="/" />
                      <SubmitButton className="btn-ghost py-1.5 text-sm">Skip</SubmitButton>
                    </form>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {alerts.length ? (
        <ul className="mb-5 flex flex-col gap-2" aria-label="Budget alerts">
          {alerts.map((b) => (
            <li
              key={b.id}
              className={`flex items-start gap-3 rounded-xl px-4 py-3 text-sm ${
                b.state === "over" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"
              }`}
            >
              <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                <b>{b.categoryName}</b>{" "}
                {b.state === "over"
                  ? `is over budget by ${formatMoney(b.left.replace("-", ""), cur)}.`
                  : `has used ${Math.floor(b.percent)}% of ${formatMoney(b.available, cur)}. ${formatMoney(b.left, cur)} left.`}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <section className="card mb-5 grid gap-4 p-5" aria-labelledby="month-heading">
        <h2 id="month-heading" className="sr-only">
          This month
        </h2>
        {budgetRows.length ? (
          <div className="grid gap-2">
            <p className="text-sm text-muted">{over ? "Over budget this month" : "Left to spend this month"}</p>
            <p className={`tabular font-display text-4xl font-extrabold tracking-tight ${over ? "text-bad" : ""}`}>
              {formatMoney(left.replace("-", ""), cur)}
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2">
              <div
                className={`h-full rounded-full ${over ? "bg-bad" : pct >= 80 ? "bg-warn" : "bg-accent"}`}
                style={{ width: `${Math.min(100, pct)}%` }}
              />
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="tabular text-muted">
                {formatMoney(budgetSpent, cur)} of {formatMoney(budgetTotal, cur)} budgeted
              </span>
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent">
                {days} day{days === 1 ? "" : "s"} left
              </span>
            </div>
            {!over ? (
              <p className="text-sm">
                <b className="tabular">{formatMoney(divideAmount(left, days), cur)}</b>{" "}
                <span className="text-muted">a day is safe to spend</span>
              </p>
            ) : null}
          </div>
        ) : (
          <div className="grid gap-1">
            <p className="text-sm text-muted">Spent this month</p>
            <p className="tabular font-display text-4xl font-extrabold tracking-tight">{formatMoney(totals.expense, cur)}</p>
            {writer ? (
              <Link href="/budgets/new" className="text-sm font-semibold text-accent">
                Set a budget to see what&apos;s left to spend →
              </Link>
            ) : null}
          </div>
        )}
        <dl className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-surface-2 px-3 py-2.5">
            <dt className="text-[11px] font-semibold tracking-wider text-muted uppercase">Income</dt>
            <dd className="tabular text-sm font-bold text-accent sm:text-base">{formatMoney(totals.income, cur)}</dd>
          </div>
          <div className="rounded-xl bg-surface-2 px-3 py-2.5">
            <dt className="text-[11px] font-semibold tracking-wider text-muted uppercase">Spent</dt>
            <dd className="tabular text-sm font-bold sm:text-base">{formatMoney(totals.expense, cur)}</dd>
          </div>
          <div className="rounded-xl bg-surface-2 px-3 py-2.5">
            <dt className="text-[11px] font-semibold tracking-wider text-muted uppercase">Left over</dt>
            <dd className={`tabular text-sm font-bold sm:text-base ${net.startsWith("-") ? "text-bad" : ""}`}>
              {formatMoney(net, cur)}
            </dd>
          </div>
        </dl>
        {totals.saved !== "0.00" || totals.debtPaid !== "0.00" ? (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            {totals.saved !== "0.00" ? (
              <Link href="/goals" className="hover:underline">
                Saved <b className="tabular text-ink">{formatMoney(totals.saved, cur)}</b>
              </Link>
            ) : null}
            {totals.debtPaid !== "0.00" ? (
              <Link href="/debts" className="hover:underline">
                Debt paid <b className="tabular text-ink">{formatMoney(totals.debtPaid, cur)}</b>
              </Link>
            ) : null}
          </p>
        ) : null}
      </section>

      <PrioritiesCard steps={advice.priorities} snapshot={advice.snapshot} currency={cur} hideSavings={hideSavings} />

      {budgetRows.length ? (
        <section className="mb-5" aria-labelledby="budgets-heading">
          <div className="mb-2 flex items-baseline justify-between px-2">
            <h2 id="budgets-heading" className="text-lg font-bold">
              Budgets
            </h2>
            <Link href="/budgets" className="inline-flex items-center gap-1 text-sm font-semibold text-accent">
              All budgets <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          <div className="flex flex-col gap-3">
            {budgetRows.slice(0, 4).map((b) => (
              <BudgetRow key={b.id} b={b} currency={cur} href="/budgets" />
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="recent-heading" className="mb-5">
        <div className="mb-2 flex items-baseline justify-between px-2">
          <h2 id="recent-heading" className="text-lg font-bold">
            Recent
          </h2>
          <Link href="/activity" className="inline-flex items-center gap-1 text-sm font-semibold text-accent">
            All activity <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
        {recent.rows.length ? (
          <GroupedTransactions rows={recent.rows} today={today} showPayer={members.length > 1} baseCurrency={cur} />
        ) : (
          <p className="card p-5 text-sm text-muted">
            Nothing logged yet. Tap <b className="text-ink">Add</b> to record an expense or income.
          </p>
        )}
      </section>

      <section className="card p-5" aria-labelledby="accounts-heading">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="accounts-heading" className="text-lg font-bold">
            Accounts
          </h2>
          <span className="flex items-center gap-4">
            <SavingsToggle hidden={hideSavings} back="/" compact />
            <Link href="/accounts" className="text-sm font-semibold text-accent">
              Manage
            </Link>
          </span>
        </div>
        <ul className="flex flex-col divide-y divide-line">
          {everyday.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{a.name}</span>
                <span className="block text-sm text-muted">
                  {accountTypeLabel(a.type)}
                  {a.visibility === "household" ? " · Household" : ""}
                </span>
              </span>
              {hideSavings && isSavingsType(a.type) ? (
                <span className="font-semibold">
                  <HiddenAmount currency={a.currency === "MYR" ? "RM" : a.currency} />
                </span>
              ) : (
                <span className={`tabular font-semibold ${a.balance.startsWith("-") ? "text-bad" : ""}`}>
                  {formatMoney(a.balance, a.currency)}
                </span>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-2 flex justify-between border-t border-line pt-3 text-sm">
          <span className="text-muted">{hideSavings ? `Everyday money in ${cur}` : `Total in ${cur}`}</span>
          <span className="tabular font-bold">{formatMoney(totalBalance, cur)}</span>
        </div>
      </section>
    </>
  );
}
