import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BudgetRow } from "@/components/budget-row";
import { PageHeader } from "@/components/page-header";
import { PlanTabs } from "@/components/plan-tabs";
import { canWrite, requireUser } from "@/lib/auth";
import { getBudgetStatuses } from "@/lib/budgets";
import { daysLeftInMonth, formatMonth, isValidMonth, shiftMonth, todayIn } from "@/lib/dates";
import { divideAmount, formatMoney, percentOf, subtractAmounts, sumAmounts } from "@/lib/money";

export const metadata: Metadata = { title: "Budgets" };

export default async function BudgetsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { user, household } = await requireUser();
  const { month: rawMonth } = await searchParams;
  const today = todayIn(household.timezone);
  const thisMonth = today.slice(0, 7);
  const month = isValidMonth(rawMonth) ? rawMonth : thisMonth;
  const isCurrent = month === thisMonth;
  const statuses = await getBudgetStatuses(household.id, user.id, month);
  const cur = household.baseCurrency;

  const available = sumAmounts(statuses.map((b) => b.available));
  const spent = sumAmounts(statuses.map((b) => b.spent));
  const left = subtractAmounts(available, spent);
  const pct = percentOf(spent, available);
  const writer = canWrite(user);

  return (
    <>
      <PageHeader
        eyebrow={`${formatMonth(month)} · resets on the 1st`}
        title="Budgets"
        action={
          writer ? (
            <Link href="/budgets/new" className="btn-primary">
              <Plus size={16} aria-hidden="true" /> Add
            </Link>
          ) : null
        }
      />
      <PlanTabs active="/budgets" />

      <div className="mb-4 flex items-center gap-1">
        <Link href={`/budgets?month=${shiftMonth(month, -1)}`} className="btn-ghost px-3" aria-label="Previous month">
          ‹
        </Link>
        <span className="min-w-36 text-center font-display text-lg font-bold">{formatMonth(month)}</span>
        <Link href={`/budgets?month=${shiftMonth(month, 1)}`} className="btn-ghost px-3" aria-label="Next month">
          ›
        </Link>
        {!isCurrent ? (
          <Link href="/budgets" className="ml-2 text-sm font-semibold text-accent">
            This month
          </Link>
        ) : null}
      </div>

      {statuses.length ? (
        <>
          <div className="card mb-5 flex flex-col gap-2 p-5">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted">{left.startsWith("-") ? "Over budget" : "Left to spend"}</span>
              <span className="tabular text-sm text-muted">{Math.round(pct)}% used</span>
            </div>
            <p className={`tabular font-display text-3xl font-extrabold ${left.startsWith("-") ? "text-bad" : ""}`}>
              {formatMoney(left.replace("-", ""), cur)}
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2">
              <div
                className={`h-full rounded-full ${left.startsWith("-") ? "bg-bad" : pct >= 80 ? "bg-warn-bar" : "bg-accent"}`}
                style={{ width: `${Math.min(100, pct)}%` }}
              />
            </div>
            <p className="tabular text-sm text-muted">
              {formatMoney(spent, cur)} of {formatMoney(available, cur)}
              {isCurrent && !left.startsWith("-")
                ? ` · ${formatMoney(divideAmount(left, daysLeftInMonth(today)), cur)} a day for ${daysLeftInMonth(today)} more day${daysLeftInMonth(today) === 1 ? "" : "s"}`
                : ""}
            </p>
          </div>
          <div className="flex flex-col gap-3">
            {statuses.map((b) => (
              <BudgetRow
                key={b.id}
                b={b}
                currency={cur}
                href={writer && (b.ownerId === user.id || b.visibility === "household") ? `/budgets/${b.id}` : undefined}
              />
            ))}
          </div>
        </>
      ) : (
        <div className="card flex flex-col gap-3 p-5">
          <p className="font-semibold">No budgets {isCurrent ? "yet" : "for this month"}.</p>
          <p className="text-sm text-muted">
            Set a monthly limit for categories like Groceries or Dining out. BudgetBudie shows what&apos;s left and warns you
            at 80% and 100%.
          </p>
          {writer && isCurrent ? (
            <Link href="/budgets/new" className="btn-primary self-start">
              Add your first budget
            </Link>
          ) : null}
        </div>
      )}
    </>
  );
}
