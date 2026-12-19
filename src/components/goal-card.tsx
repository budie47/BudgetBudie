import Link from "next/link";
import { formatShortMonth, shiftMonth } from "@/lib/dates";
import type { GoalStatus } from "@/lib/goals";
import { formatMoney } from "@/lib/money";
import { VisibilityPill } from "./visibility-pill";

const STATUS = {
  done: { label: "Reached", className: "bg-accent-soft text-accent" },
  on_track: { label: "On track", className: "bg-accent-soft text-accent" },
  behind: { label: "Behind", className: "bg-warn-soft text-warn" },
  no_date: null,
  no_target: null,
} as const;

/** One line on how the goal is going: what's needed per month, or when it's reached at the current pace. */
export function goalSummary(g: GoalStatus, today: string): string {
  const p = g.projection;
  if (g.card) {
    const c = g.card.cover;
    if (!c) return `For ${g.card.name}`;
    if (Number(c.owed) === 0) return `${g.card.name} has nothing to pay`;
    return Number(c.short) === 0 ? `${g.card.name} is fully covered` : `${g.card.name} owes ${formatMoney(c.owed, g.currency)} · ${formatMoney(c.short, g.currency)} not covered`;
  }
  if (p.status === "no_target") return "No target";
  const month = today.slice(0, 7);
  const money = (n: number) => formatMoney(n.toFixed(2), g.currency);
  if (p.status === "done") return `Target of ${formatMoney(g.targetAmount, g.currency)} reached`;
  const atPace =
    g.pace > 0 && p.monthsAtPace !== null
      ? `${money(g.pace)} a month recently · reaches target ${formatShortMonth(shiftMonth(month, Math.max(0, p.monthsAtPace - 1)))}`
      : null;
  if (p.status === "no_date") return atPace ?? "No target date · add money to see when you'll get there";
  const by = formatShortMonth(g.targetDate!.slice(0, 7));
  if (g.targetDate! < today) return `Target date ${by} has passed · ${money(p.remaining)} to go`;
  if (p.status === "on_track") return atPace ?? `Target ${by} · ${money(p.neededPerMonth!)} a month`;
  return `Target ${by} · needs ${money(p.neededPerMonth!)} a month`;
}

export function GoalBar({ g }: { g: GoalStatus }) {
  // A card pot fills up towards what's owed on the card.
  const owed = Number(g.card?.cover?.owed ?? 0);
  const percent = owed > 0 ? (Number(g.card!.cover!.aside) / owed) * 100 : g.percent;
  if (percent === null) return null;
  return (
    <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="presentation">
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(2, percent))}%`, backgroundColor: g.color }} />
    </div>
  );
}

export function GoalCard({ g, today, href }: { g: GoalStatus; today: string; href?: string }) {
  const status = STATUS[g.projection.status];
  const body = (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: g.color }} />
          <span className="truncate font-semibold">{g.name}</span>
          {g.isEmergencyFund ? (
            <span className="shrink-0 rounded-full bg-info-soft px-2 py-0.5 text-xs font-bold text-info">Emergency fund</span>
          ) : null}
        </span>
        {status ? <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${status.className}`}>{status.label}</span> : null}
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="tabular">
          <b className="font-display text-xl">{formatMoney(g.saved, g.currency)}</b>{" "}
          {g.targetAmount ? <span className="text-sm text-muted">of {formatMoney(g.targetAmount, g.currency)}</span> : null}
          {g.card ? <span className="text-sm text-muted">put aside</span> : null}
        </span>
        {g.percent !== null ? <span className="tabular text-sm text-muted">{Math.floor(g.percent)}%</span> : null}
      </div>
      <GoalBar g={g} />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted">
        <span>{goalSummary(g, today)}</span>
        <VisibilityPill visibility={g.visibility} />
      </div>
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
