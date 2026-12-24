import { and, eq, inArray, sql } from "drizzle-orm";
import { ArrowRight, CalendarClock, CreditCard, Plane, Plus, Repeat, ScanLine, Tags } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { receipts } from "@/db/schema";
import { PrioritiesCard } from "@/components/advice";
import { Avatar } from "@/components/avatar";
import { dueText } from "@/components/bill-row";
import { BudgetSummary, budgetsForHome } from "@/components/budget-summary";
import { SubmitButton } from "@/components/form-bits";
import { MonthHero } from "@/components/month-hero";
import { PageHeader } from "@/components/page-header";
import { TodoItem, type TodoTone } from "@/components/todo-list";
import { GroupedTransactions } from "@/components/transaction-list";
import { countUncategorised, getAdvice } from "@/lib/advisor";
import { canWrite, requireUser } from "@/lib/auth";
import { getBudgetStatuses, getDailyBudgetSpending } from "@/lib/budgets";
import { getDebts, dueSoon } from "@/lib/debts";
import { getGoals } from "@/lib/goals";
import { accountTypeLabel, isSavingsType } from "@/lib/defaults";
import { HiddenAmount, SavingsToggle } from "@/components/savings-toggle";
import { formatDayMonth, monthName, monthRange, todayIn } from "@/lib/dates";
import { formatAmount, formatMoney, subtractAmounts, sumAmounts } from "@/lib/money";
import { getAccountsWithBalances, getActivity, getMembers, getMonthTotals } from "@/lib/queries";
import { getActiveTrip, getTripBreakdown } from "@/lib/trips";
import { getBills } from "@/lib/recurring";
import { spendingPace } from "@/lib/spending-pace";
import { markRecurringPaid } from "./recurring/actions";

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
  const [advice, uncategorised, dailySpending] = await Promise.all([
    getAdvice({ user, household, today }, { accounts: accountRows, bills, debts }),
    countUncategorised(household.id, user.id, today),
    getDailyBudgetSpending(household.id, budgetRows, month),
  ]);
  const tripSpent = trip ? sumAmounts((await getTripBreakdown(trip.id)).byCategory.map((c) => c.total)) : null;
  const toReview = receiptCounts.filter((c) => c.status === "ready" || c.status === "failed").reduce((a, c) => a + c.n, 0);
  const reading = receiptCounts.filter((c) => c.status === "queued" || c.status === "reading").reduce((a, c) => a + c.n, 0);

  const budgetTotal = sumAmounts(budgetRows.map((b) => b.available));
  const budgetSpent = sumAmounts(budgetRows.map((b) => b.spent));
  const left = subtractAmounts(budgetTotal, budgetSpent);
  const pace = spendingPace(dailySpending, today);
  const net = subtractAmounts(totals.income, totals.expense);
  const everyday = accountRows.filter((a) => a.type !== "loan");
  // With savings hidden, their balances are masked and left out of the total.
  const hideSavings = user.hideSavings;
  const totalBalance = sumAmounts(
    everyday.filter((a) => a.currency === cur && !(hideSavings && isSavingsType(a.type))).map((a) => a.balance),
  );
  const writer = canWrite(user);
  const hasTodos = !!(cardsToPay.length || reminders.length || billsDue.length || toReview || reading || uncategorised);
  const dueTone = (days: number): TodoTone => (days <= 3 ? "urgent" : "soon");

  return (
    <div data-wide-page>
      <PageHeader
        eyebrow={household.name}
        title={monthName(month, "long")}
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
        <div className="card mb-4 flex flex-col gap-3 border-accent bg-accent-soft p-5">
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

      {/* One column on phones, in this order. On wide screens the second group moves to the right-hand column. */}
      <div className="grid items-start gap-x-6 gap-y-5 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
        <div className="flex min-w-0 flex-col gap-4">
          {budgetRows.length ? (
            <MonthHero month={month} left={left} spent={budgetSpent} budget={budgetTotal} pace={pace} currency={cur} />
          ) : (
            <section aria-labelledby="month-heading" className="flex flex-col gap-1 rounded-[20px] bg-hero p-5 text-hero-ink">
              <h2 id="month-heading" className="font-sans text-base font-normal text-hero-muted">
                Spent in {monthName(month, "long")}
              </h2>
              <p className="tabular font-display text-[2.5rem] leading-tight font-semibold tracking-tight sm:text-5xl">
                {formatMoney(totals.expense, cur)}
              </p>
              {writer ? (
                <Link href="/budgets/new" className="self-start py-2 font-semibold underline underline-offset-4">
                  Set a budget to see what&apos;s left to spend
                </Link>
              ) : null}
            </section>
          )}

          <div className="card flex flex-col gap-2 px-4 py-3.5">
            <dl className="grid grid-cols-3 gap-3">
              <div>
                <dt className="text-sm text-muted">Income</dt>
                <dd className="tabular font-semibold text-accent xl:text-lg">{formatAmount(totals.income).replace("-", "−")}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Spent</dt>
                <dd className="tabular font-semibold xl:text-lg">{formatAmount(totals.expense).replace("-", "−")}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Left over</dt>
                <dd className={`tabular font-semibold xl:text-lg ${net.startsWith("-") ? "text-bad" : ""}`}>{formatAmount(net).replace("-", "−")}</dd>
              </div>
            </dl>
            {totals.saved !== "0.00" || totals.debtPaid !== "0.00" ? (
              <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2 text-sm text-muted">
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
          </div>

          {trip ? (
            <Link
              href={`/trips/${trip.id}`}
              className="flex items-center gap-3 rounded-2xl bg-info-soft px-4 py-3 text-sm text-info transition hover:brightness-95"
            >
              <Plane size={18} className="shrink-0" aria-hidden="true" />
              <span className="flex-1">
                <b>{trip.name}</b> · {formatMoney(tripSpent, cur)} spent
                {trip.budget ? ` of ${formatMoney(trip.budget, cur)}` : ""}. New expenses start in {trip.currency}.
              </span>
              <span className="font-semibold">Trip ›</span>
            </Link>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {hasTodos ? (
            <section aria-labelledby="todo-heading">
              <SectionHeading id="todo-heading" title="To do" />
              <ul className="card flex flex-col divide-y divide-line px-4">
                {cardsToPay.map((p) => {
                  const cover = p.card!.cover!;
                  return (
                    <TodoItem
                      key={p.id}
                      icon={CreditCard}
                      tone={Number(cover.short) > 0 ? "urgent" : "soon"}
                      title={`Pay ${p.card!.name}`}
                      href={`/goals/${p.id}`}
                      detail={
                        <>
                          {formatMoney(cover.payable, p.currency)} is ready in {p.name}
                          {Number(cover.short) > 0 ? `, ${formatMoney(cover.short, p.currency)} isn't covered` : ""}
                        </>
                      }
                      action={
                        writer ? (
                          <Link
                            href={`/add?type=transfer&goal=${p.id}&account=${p.accountId}&to=${p.card!.id}&amount=${cover.payable}&return=${encodeURIComponent(`/goals/${p.id}`)}`}
                            className="btn-primary min-h-11"
                            aria-label={`Pay ${p.card!.name}`}
                          >
                            Pay
                          </Link>
                        ) : null
                      }
                    />
                  );
                })}
                {reminders.map((d) => {
                  const { days, date } = d.due!;
                  return (
                    <TodoItem
                      key={d.id}
                      icon={CalendarClock}
                      tone={dueTone(days)}
                      title={`Pay ${d.name}`}
                      href="/debts"
                      detail={
                        <>
                          {d.monthlyPayment ? `${formatMoney(d.monthlyPayment, d.currency)}, due ` : "Due "}
                          {days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`} ({formatDayMonth(date)})
                        </>
                      }
                      action={
                        writer ? (
                          <Link href={`/add?type=transfer&to=${d.id}&return=%2Fdebts`} className="btn-primary min-h-11" aria-label={`Pay ${d.name}`}>
                            Pay
                          </Link>
                        ) : null
                      }
                    />
                  );
                })}
                {billsDue.map((b) => (
                  <TodoItem
                    key={b.id}
                    icon={Repeat}
                    tone={b.dueIn <= 3 ? dueTone(b.dueIn) : "plain"}
                    title={b.name}
                    href="/recurring"
                    detail={
                      <>
                        <span className="tabular">{formatMoney(b.amount, b.currency)}</span> · {dueText(b)}
                      </>
                    }
                    action={
                      writer ? (
                        <form action={markRecurringPaid}>
                          <input type="hidden" name="id" value={b.id} />
                          <input type="hidden" name="back" value="/" />
                          <SubmitButton className="btn-ghost min-h-11" pendingText="Adding…">
                            {b.type === "income" ? "Mark received" : "Mark paid"}
                            <span className="sr-only">: {b.name}</span>
                          </SubmitButton>
                        </form>
                      ) : null
                    }
                  />
                ))}
                {toReview || reading ? (
                  <TodoItem
                    icon={ScanLine}
                    title={
                      toReview
                        ? `${toReview} receipt${toReview === 1 ? "" : "s"} to review`
                        : `${reading} receipt${reading === 1 ? "" : "s"} being read`
                    }
                    detail={toReview ? (reading ? `${reading} more being read` : "Check the items, then save") : "You can review it in about a minute"}
                    action={
                      <Link href="/receipts" className="btn-ghost min-h-11" aria-label={toReview ? "Review receipts" : "View receipts"}>
                        {toReview ? "Review" : "View"}
                      </Link>
                    }
                  />
                ) : null}
                {uncategorised ? (
                  <TodoItem
                    icon={Tags}
                    title={`${uncategorised} expense${uncategorised === 1 ? "" : "s"} to sort`}
                    detail="No category yet, from the last 30 days"
                    action={
                      <Link href="/activity?category=none&month=all" className="btn-ghost min-h-11" aria-label="Sort expenses into categories">
                        Sort
                      </Link>
                    }
                  />
                ) : null}
              </ul>
            </section>
          ) : null}

          {budgetRows.length ? (
            <section aria-labelledby="budgets-heading">
              <SectionHeading id="budgets-heading" title="Budgets" href="/budgets" link="All budgets" />
              <BudgetSummary rows={budgetsForHome(budgetRows, 5)} monthPercent={(pace.day / pace.daysInMonth) * 100} currency={cur} />
            </section>
          ) : null}

          <PrioritiesCard steps={advice.priorities} snapshot={advice.snapshot} currency={cur} hideSavings={hideSavings} />
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <section aria-labelledby="recent-heading">
            <SectionHeading id="recent-heading" title="Recent" href="/activity" link="All activity" />
            {recent.rows.length ? (
              <div className="card px-2 py-3">
                <GroupedTransactions rows={recent.rows} today={today} showPayer={members.length > 1} baseCurrency={cur} />
              </div>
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
        </div>
      </div>
    </div>
  );
}

function SectionHeading({ id, title, href, link }: { id: string; title: string; href?: string; link?: string }) {
  return (
    <div className="flex min-h-11 items-center justify-between px-1">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {href ? (
        <Link href={href} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent">
          {link} <ArrowRight size={14} aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );
}
