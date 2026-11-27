import Link from "next/link";
import type { DebtStatus } from "@/lib/debts";
import { debtKindLabel } from "@/lib/defaults";
import { formatDayMonth, formatShortMonth } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { VisibilityPill } from "./visibility-pill";

function ordinal(n: number) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
}

export function DueBadge({ d }: { d: DebtStatus }) {
  if (!d.due) return null;
  if (d.due.paid) return <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent">Paid for {formatDayMonth(d.due.date)}</span>;
  const text = d.due.days === 0 ? "Due today" : d.due.days === 1 ? "Due tomorrow" : `Due in ${d.due.days} days`;
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${d.due.days <= 3 ? "bg-bad-soft text-bad" : d.due.days <= 7 ? "bg-warn-soft text-warn" : "bg-surface-2 text-muted"}`}>
      {text}
    </span>
  );
}

export function debtLine(d: DebtStatus): string {
  const parts: string[] = [];
  if (d.monthlyPayment && Number(d.monthlyPayment) > 0) {
    parts.push(`${formatMoney(d.monthlyPayment, d.currency)}${d.dueDay ? ` on the ${ordinal(d.dueDay)}` : " a month"}`);
  } else if (d.dueDay && d.due) parts.push(`Due ${formatDayMonth(d.due.date)}`);
  if (Number(d.owed) === 0) parts.push("Paid off");
  else if (d.neverPaidOff) parts.push("Payments don't cover the interest");
  else if (d.payoffMonth && d.type === "loan") parts.push(`paid off around ${formatShortMonth(d.payoffMonth)}`);
  else if (d.type === "loan" && !d.paymentForEstimate) parts.push("Add the monthly instalment to see a payoff date");
  return parts.join(" · ");
}

export function DebtCard({ d, canPay }: { d: DebtStatus; canPay: boolean }) {
  return (
    <div className="card flex flex-col gap-2.5 p-4">
      <Link href={`/accounts/${d.id}`} className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="block truncate font-semibold">{d.name}</span>
            <span className="block text-sm text-muted">{d.type === "credit_card" ? "Credit card" : debtKindLabel(d.debtKind)}</span>
          </span>
          <DueBadge d={d} />
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="tabular">
            <b className="font-display text-xl">{formatMoney(d.owed, d.currency)}</b>{" "}
            <span className="text-sm text-muted">
              {d.originalAmount && Number(d.originalAmount) > 0 ? `left of ${formatMoney(d.originalAmount, d.currency)}` : "owed"}
            </span>
          </span>
          {d.percentPaid !== null ? <span className="tabular text-sm text-muted">{Math.floor(d.percentPaid)}% paid</span> : null}
        </div>
        {d.percentPaid !== null ? (
          <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="presentation">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.max(2, d.percentPaid))}%` }} />
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted">
          <span>{debtLine(d)}</span>
          <VisibilityPill visibility={d.visibility} />
        </div>
      </Link>
      {canPay && Number(d.owed) > 0 ? (
        <Link href={`/add?type=transfer&to=${d.id}&return=%2Fdebts`} className="btn-ghost self-start">
          Record a payment
        </Link>
      ) : null}
    </div>
  );
}
