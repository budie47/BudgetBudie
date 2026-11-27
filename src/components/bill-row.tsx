import { Repeat } from "lucide-react";
import Link from "next/link";
import { formatDayMonth } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { Bill } from "@/lib/recurring";

const UNIT = { weekly: ["week", "weeks"], monthly: ["month", "months"], yearly: ["year", "years"] } as const;

export function billSchedule(b: Bill) {
  return b.every === 1 ? `Every ${UNIT[b.frequency][0]}` : `Every ${b.every} ${UNIT[b.frequency][1]}`;
}

export function dueText(b: Bill) {
  if (!b.active) return "Paused";
  if (b.dueIn < 0) return `Overdue since ${formatDayMonth(b.nextDate)}`;
  if (b.dueIn === 0) return "Due today";
  if (b.dueIn === 1) return "Due tomorrow";
  return b.dueIn <= 14 ? `Due in ${b.dueIn} days` : `Next ${formatDayMonth(b.nextDate)}`;
}

export function BillRow({ b, href }: { b: Bill; href?: string }) {
  const color = b.categoryColor ?? "#5C6F8A";
  const soon = b.active && b.dueIn <= 3;
  const body = (
    <>
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: `${color}22`, color }}>
        <Repeat size={17} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{b.name}</span>
        <span className="block truncate text-sm text-muted">
          {[billSchedule(b), b.type === "transfer" ? `${b.accountName} → ${b.toAccountName}` : b.accountName, b.autoAdd ? "added automatically" : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`tabular block font-semibold ${b.type === "income" ? "text-accent" : ""}`}>
          {b.type === "income" ? "+" : b.type === "expense" ? "−" : ""}
          {formatMoney(b.amount, b.currency)}
        </span>
        <span className={`block text-xs ${soon ? (b.dueIn < 0 ? "font-bold text-bad" : "font-bold text-warn") : "text-muted"}`}>{dueText(b)}</span>
      </span>
    </>
  );
  const cls = `flex items-center gap-3 rounded-xl px-2 py-2.5 ${b.active ? "" : "opacity-60"}`;
  return href ? (
    <Link href={href} className={`${cls} transition hover:bg-surface-2`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
