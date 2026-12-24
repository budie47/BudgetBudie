import { ArrowLeftRight } from "lucide-react";
import Link from "next/link";
import { Avatar } from "./avatar";
import { categoryIcon } from "./category-icon";
import { formatDayLabel } from "@/lib/dates";
import { formatMoney, sumAmounts } from "@/lib/money";
import type { ActivityRow } from "@/lib/queries";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

function transferTitle(t: ActivityRow) {
  // Paying a card from its pot is a payment first.
  if (t.toAccountType === "credit_card" && t.toAccountId !== t.goalAccountId) return `Paid ${t.toAccountName}`;
  if (t.goalName) return t.toAccountId === t.goalAccountId ? `To ${t.goalName}` : `From ${t.goalName}`;
  if (t.toAccountType === "loan" || t.toAccountType === "credit_card") return `Paid ${t.toAccountName}`;
  return `To ${t.toAccountName}`;
}

export function TransactionRow({ t, showPayer = false, baseCurrency = "MYR" }: { t: ActivityRow; showPayer?: boolean; baseCurrency?: string }) {
  const transfer = t.type === "transfer";
  const title = transfer ? transferTitle(t) : t.merchant || t.categoryName || (t.type === "income" ? "Income" : "Expense");
  const color = transfer ? "#5C6F8A" : (t.categoryColor ?? "#8A9A93");
  const details = transfer
    ? [`${t.accountName} → ${t.toAccountName}`, t.goalName ? "pot" : null, t.note]
    : [t.merchant ? t.categoryName : null, t.accountName, t.tripName, showPayer ? t.paidByName.split(" ")[0] : null, t.receiptId ? "receipt" : null, t.note];
  const Icon = transfer ? ArrowLeftRight : categoryIcon(t.categoryName);
  const foreign = !transfer && t.currency !== baseCurrency;
  return (
    <Link
      href={`/transactions/${t.id}`}
      className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
    >
      <span className="relative shrink-0">
        <span
          aria-hidden="true"
          className="grid size-10 place-items-center rounded-xl text-xs font-bold"
          style={{ backgroundColor: `${color}22`, color }}
        >
          {Icon ? <Icon size={18} /> : initials(t.categoryName ?? title)}
        </span>
        {showPayer ? (
          <span className="absolute -right-1.5 -bottom-1.5">
            <Avatar name={t.paidByName} id={t.paidById} size={18} ring />
          </span>
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{title}</span>
        <span className="block truncate text-sm text-muted">{details.filter(Boolean).join(" · ")}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`tabular block font-semibold ${t.type === "income" ? "text-accent" : transfer ? "text-muted" : ""}`}>
          {t.type === "income" ? "+" : t.type === "expense" ? "−" : ""}
          {formatMoney(t.amount, t.currency)}
        </span>
        {foreign ? <span className="tabular block text-xs text-muted">{formatMoney(t.baseAmount, baseCurrency)}</span> : null}
        {transfer && t.toCurrency && t.toCurrency !== t.currency && t.toAmount ? (
          <span className="tabular block text-xs text-muted">→ {formatMoney(t.toAmount, t.toCurrency)}</span>
        ) : null}
      </span>
    </Link>
  );
}

export function GroupedTransactions({
  rows,
  today,
  showPayer = false,
  baseCurrency = "MYR",
}: {
  rows: ActivityRow[];
  today: string;
  showPayer?: boolean;
  baseCurrency?: string;
}) {
  const groups: { date: string; items: ActivityRow[] }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.date === row.occurredOn) last.items.push(row);
    else groups.push({ date: row.occurredOn, items: [row] });
  }
  return (
    <div className="flex flex-col gap-5">
      {groups.map((g) => {
        // Day subtotal of spending, for the heading.
        const spent = sumAmounts(g.items.filter((i) => i.type === "expense").map((i) => i.baseAmount));
        return (
          <section key={g.date}>
            <h2 className="mb-1 flex justify-between px-2 font-sans text-xs font-bold tracking-wider text-muted uppercase">
              <span>{formatDayLabel(g.date, today)}</span>
              {spent !== "0.00" ? <span className="tabular">−{formatMoney(spent, baseCurrency)}</span> : null}
            </h2>
            <div className="flex flex-col">
              {g.items.map((t) => (
                <TransactionRow key={t.id} t={t} showPayer={showPayer} baseCurrency={baseCurrency} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
