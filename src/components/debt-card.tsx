import { Check, Minus, X } from "lucide-react";
import Link from "next/link";
import type { DebtMonth, DebtStatus } from "@/lib/debts";
import type { GoalStatus } from "@/lib/goals";
import { debtKindLabel } from "@/lib/defaults";
import { formatDayMonth, formatMonth, formatShortMonth, monthName } from "@/lib/dates";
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

export function StatusPill({ status }: { status: "paid" | "unpaid" }) {
  return status === "paid" ? (
    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-bold text-accent">Paid</span>
  ) : (
    <span className="rounded-full bg-bad-soft px-2 py-0.5 text-xs font-bold text-bad">Unpaid</span>
  );
}

/** What was paid in a month, next to the minimum it needed. */
export function paidText(m: DebtMonth, d: DebtStatus): string {
  const paid = Number(m.paid) > 0;
  if (!d.minimum) return paid ? `${formatMoney(m.paid, d.currency)} paid` : "No payment";
  if (m.status === "paid" || !paid) return paid ? `${formatMoney(m.paid, d.currency)} paid` : `${formatMoney(d.minimum, d.currency)} to pay`;
  return `${formatMoney(m.paid, d.currency)} of ${formatMoney(d.minimum, d.currency)} paid`;
}

function MonthIcon({ status }: { status: DebtMonth["status"] }) {
  if (status === "paid") return <Check size={16} strokeWidth={3} className="text-accent" aria-hidden="true" />;
  if (status === "unpaid") return <X size={16} strokeWidth={3} className="text-bad" aria-hidden="true" />;
  return <Minus size={16} className="text-muted/60" aria-hidden="true" />;
}

/** This month's status, then a tick or cross for each of the last six months. */
function MonthlyStatus({ d }: { d: DebtStatus }) {
  const recent = d.months.slice(-6);
  const now = recent.at(-1)!;
  if (!recent.some((m) => m.status)) return null;
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface-2/60 p-3">
      {now.status ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
          <span className="flex items-center gap-2 font-semibold">
            {monthName(now.month, "long")} <StatusPill status={now.status} />
          </span>
          <span className="tabular text-muted">{paidText(now, d)}</span>
        </div>
      ) : null}
      <ol className="grid grid-cols-6 gap-1" aria-label="Payments in the last six months">
        {recent.map((m) => (
          <li key={m.month} className="flex flex-col items-center gap-0.5 rounded-lg bg-surface py-1.5 text-xs">
            <span className="text-muted" aria-hidden="true">
              {monthName(m.month)}
            </span>
            <MonthIcon status={m.status} />
            <span className="sr-only">
              {formatMonth(m.month)}: {m.status ? `${m.status}, ${paidText(m, d)}` : "nothing due"}
            </span>
          </li>
        ))}
      </ol>
    </div>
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

/** `pot` is the pot that pays this card, if there is one. */
export function DebtCard({ d, canPay, pot }: { d: DebtStatus; canPay: boolean; pot?: GoalStatus }) {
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
        <div>
          <div className="flex items-baseline justify-between gap-3 text-xs font-bold tracking-wider text-muted uppercase">
            <span>Outstanding</span>
            {d.percentPaid !== null ? <span className="tabular normal-case tracking-normal">{Math.floor(d.percentPaid)}% paid</span> : null}
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="tabular">
              <b className="font-display text-xl">{formatMoney(d.owed, d.currency)}</b>
              {d.originalAmount && Number(d.originalAmount) > 0 ? (
                <span className="text-sm text-muted"> of {formatMoney(d.originalAmount, d.currency)}</span>
              ) : null}
            </span>
            {d.paymentsLeft ? (
              <span className="tabular text-sm whitespace-nowrap text-muted">
                <b className="text-ink">{d.paymentsLeft}</b> {d.paymentsLeft === 1 ? "payment" : "payments"} left
              </span>
            ) : null}
          </div>
        </div>
        {d.percentPaid !== null ? (
          <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="presentation">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.max(2, d.percentPaid))}%` }} />
          </div>
        ) : null}
        {Number(d.owed) > 0 ? <MonthlyStatus d={d} /> : null}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted">
          <span>{debtLine(d)}</span>
          <VisibilityPill visibility={d.visibility} />
        </div>
      </Link>
      {pot?.card?.cover && Number(d.owed) > 0 ? (
        <Link href={`/goals/${pot.id}`} className="flex flex-wrap justify-between gap-x-3 rounded-xl bg-surface-2 px-3 py-2.5 text-sm hover:brightness-95">
          <span>
            <b className="tabular text-accent">{formatMoney(pot.card.cover.aside, d.currency)}</b> put aside in {pot.name}
          </span>
          {Number(pot.card.cover.short) > 0 ? (
            <span className="tabular font-semibold text-warn">{formatMoney(pot.card.cover.short, d.currency)} not covered</span>
          ) : null}
        </Link>
      ) : null}
      {canPay && Number(d.owed) > 0 ? (
        <Link href={`/add?type=transfer&to=${d.id}&return=%2Fdebts`} className="btn-ghost self-start">
          Record a payment
        </Link>
      ) : null}
    </div>
  );
}
