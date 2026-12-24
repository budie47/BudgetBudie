import Link from "next/link";
import type { BudgetStatus } from "@/lib/budgets";
import { formatMoney } from "@/lib/money";
import { VisibilityPill } from "./visibility-pill";

const BAR = { ok: "bg-accent", near: "bg-warn-bar", over: "bg-bad" } as const;

export function BudgetBar({ b }: { b: BudgetStatus }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="presentation">
      <div className={`h-full rounded-full ${BAR[b.state]}`} style={{ width: `${Math.min(100, Math.max(2, b.percent))}%` }} />
    </div>
  );
}

export function BudgetStateText({ b, currency }: { b: BudgetStatus; currency: string }) {
  if (b.state === "over") {
    return (
      <span className="rounded-full bg-bad-soft px-2 py-0.5 text-xs font-bold text-bad">
        Over {formatMoney(b.left.replace("-", ""), currency)}
      </span>
    );
  }
  return <span className="tabular text-sm text-muted">{formatMoney(b.left, currency)} left</span>;
}

export function BudgetRow({ b, currency, href }: { b: BudgetStatus; currency: string; href?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: b.color }} />
          <span className="truncate font-semibold">{b.categoryName}</span>
        </span>
        <BudgetStateText b={b} currency={currency} />
      </div>
      <BudgetBar b={b} />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted">
        <span className="tabular">
          {formatMoney(b.spent, currency)} of {formatMoney(b.available, currency)}
          {b.carried !== "0.00" ? (
            <span> (incl. {b.carried.startsWith("-") ? "−" : "+"}{formatMoney(b.carried.replace("-", ""), currency)} carried)</span>
          ) : null}
        </span>
        <VisibilityPill visibility={b.visibility} />
      </div>
      {b.visibility === "household" && b.byPerson.length > 1 ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {b.byPerson.map((p) => (
            <span key={p.userId} className="tabular text-muted">
              {p.name.split(" ")[0]} <b className="font-semibold text-ink">{formatMoney(p.spent, currency)}</b>
            </span>
          ))}
        </div>
      ) : null}
    </>
  );
  return href ? (
    <Link href={href} className="card flex flex-col gap-2.5 p-4 transition hover:bg-surface-2">
      {body}
    </Link>
  ) : (
    <div className="card flex flex-col gap-2.5 p-4">{body}</div>
  );
}
