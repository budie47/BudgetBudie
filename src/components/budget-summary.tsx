import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import type { BudgetStatus } from "@/lib/budgets";
import { formatAmount, formatMoney } from "@/lib/money";
import { categoryIcon } from "./category-icon";

const LOOK = {
  ok: { bar: "bg-accent", text: "" },
  near: { bar: "bg-warn-bar", text: "text-warn" },
  over: { bar: "bg-bad", text: "text-bad" },
} as const;

/** The budgets that need attention first, then the fullest, up to `limit`. All warnings are always shown. */
export function budgetsForHome(rows: BudgetStatus[], limit: number): BudgetStatus[] {
  const rank = { over: 0, near: 1, ok: 2 } as const;
  const sorted = [...rows].sort((a, b) => rank[a.state] - rank[b.state] || b.percent - a.percent);
  return sorted.filter((b, i) => i < limit || b.state !== "ok");
}

/** Budgets on Home: a bar each, with a mark where even spending would be today. */
export function BudgetSummary({ rows, monthPercent, currency }: { rows: BudgetStatus[]; monthPercent: number; currency: string }) {
  return (
    <div className="card px-4 pt-3">
      <p className="flex items-center gap-2 text-sm text-muted">
        <span aria-hidden="true" className="h-4 w-0.5 bg-ink" /> Where even spending would be today
      </p>
      <ul className="flex flex-col divide-y divide-line">
        {rows.map((b) => {
          const Icon = categoryIcon(b.categoryName);
          const look = LOOK[b.state];
          return (
            <li key={b.id} className="flex flex-col gap-2 py-3.5">
              <div className="flex items-center gap-2.5">
                {Icon ? (
                  <Icon size={20} aria-hidden="true" className="shrink-0" style={{ color: b.color }} />
                ) : (
                  <span aria-hidden="true" className="mx-1.25 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: b.color }} />
                )}
                <Link href="/budgets" className="min-w-0 flex-1 truncate font-semibold hover:underline">
                  {b.categoryName}
                </Link>
                <span className={`tabular flex shrink-0 items-center gap-1.5 font-semibold ${look.text}`}>
                  {b.state !== "ok" ? <AlertTriangle size={16} aria-hidden="true" /> : null}
                  {formatAmount(b.left.replace("-", ""))} {b.state === "over" ? "over" : "left"}
                </span>
              </div>
              <div className="relative h-2 rounded-full bg-surface-2" role="presentation">
                <div className={`h-full rounded-full ${look.bar}`} style={{ width: `${Math.min(100, Math.max(b.spent === "0.00" ? 0 : 2, b.percent))}%` }} />
                <div className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 bg-ink" style={{ left: `${monthPercent}%` }} />
              </div>
              <p className="tabular text-sm text-muted">
                {formatMoney(b.spent, currency)} of {formatMoney(b.available, currency)}
                {b.visibility === "household" ? " · Household" : ""}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
