import { and, asc, eq } from "drizzle-orm";
import { PiggyBank, Repeat } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { categories, goals, lineItems, trips, users } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { TransactionForm } from "@/components/transaction-form";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { getEntryOptions } from "@/lib/entry-options";
import { goalVisibleTo } from "@/lib/goals";
import { formatSource } from "@/lib/pot-math";
import { getCover } from "@/lib/pots";
import { tripVisibleTo } from "@/lib/trips";
import { formatMoney, formatRate, toFixed2 } from "@/lib/money";
import { canEditTransaction, getTransactionFor, isUuid } from "@/lib/queries";
import { updateTransaction } from "../actions";
import { DeleteTransaction } from "./delete-transaction";

export const metadata: Metadata = { title: "Entry" };

export default async function TransactionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ bill?: string }>;
}) {
  const { user, household } = await requireUser();
  const { id } = await params;
  const { bill } = await searchParams;
  if (!isUuid(id)) notFound();
  const t = await getTransactionFor(household.id, user.id, id);
  if (!t) notFound();
  const items = t.receiptId
    ? await db.select().from(lineItems).where(eq(lineItems.transactionId, t.id)).orderBy(asc(lineItems.sortOrder))
    : [];
  const receiptSection = t.receiptId ? (
    <section className="card mt-6 flex flex-col gap-2 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-sans text-sm font-bold">From a scanned receipt</h2>
        <Link href={`/receipts/${t.receiptId}`} className="text-sm font-semibold text-accent">
          View receipt
        </Link>
      </div>
      {items.length ? (
        <ul className="flex flex-col gap-1 text-sm">
          {items.map((i) => (
            <li key={i.id} className="flex justify-between gap-3">
              <span className="text-muted">
                {i.name}
                {i.quantity && Number(i.quantity) !== 1 ? ` × ${Number(i.quantity)}` : ""}
              </span>
              <span className="tabular">{toFixed2(i.amount)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  ) : null;

  const base = household.baseCurrency;
  const foreign = t.currency !== base;
  if (!canEditTransaction(t, user.id, user.role)) {
    const [[category], [payer], [creator], [goal], [trip]] = await Promise.all([
      t.categoryId ? db.select().from(categories).where(eq(categories.id, t.categoryId)).limit(1) : Promise.resolve([]),
      db.select({ name: users.name }).from(users).where(eq(users.id, t.paidBy)).limit(1),
      db.select({ name: users.name }).from(users).where(eq(users.id, t.createdBy)).limit(1),
      t.goalId
        ? db.select({ name: goals.name }).from(goals).where(and(eq(goals.id, t.goalId), goalVisibleTo(user.id))).limit(1)
        : Promise.resolve([]),
      t.tripId
        ? db.select({ name: trips.name }).from(trips).where(and(eq(trips.id, t.tripId), tripVisibleTo(user.id))).limit(1)
        : Promise.resolve([]),
    ]);
    const sign = t.type === "income" ? "+" : t.type === "expense" ? "−" : "";
    const rows: [string, string][] =
      t.type === "transfer"
        ? [
            ["Amount", formatMoney(t.amount, t.currency)],
            ["Type", "Transfer"],
            ["Date", formatDate(t.occurredOn)],
            ["From", t.accountName],
            ["To", t.toAccountName ?? ""],
            ...(t.toAccountCurrency && t.toAccountCurrency !== t.currency
              ? ([["Received", formatMoney(t.toAmount, t.toAccountCurrency)]] as [string, string][])
              : []),
            ...(goal ? ([["Pot", goal.name]] as [string, string][]) : []),
            ["Note", t.note ?? "—"],
            ["Added by", creator?.name ?? ""],
          ]
        : [
            ["Amount", `${sign}${formatMoney(t.amount, t.currency)}`],
            ...(foreign
              ? ([[`In ${base}`, `${formatMoney(t.baseAmount, base)}${t.fxRate ? ` at ${formatRate(t.fxRate)}` : ""}`]] as [string, string][])
              : []),
            ["Type", t.type === "income" ? "Income" : "Expense"],
            ["Date", formatDate(t.occurredOn)],
            ["Category", category?.name ?? "None"],
            ["Account", t.accountName],
            ...(trip ? ([["Trip", trip.name]] as [string, string][]) : []),
            [t.type === "income" ? "Received by" : "Paid by", payer?.name ?? ""],
            ["Shop or payee", t.merchant ?? "—"],
            ["Note", t.note ?? "—"],
            ["Added by", creator?.name ?? ""],
          ];
    return (
      <>
        <PageHeader
          eyebrow="Shared with you"
          title={t.type === "transfer" ? `To ${t.toAccountName}` : t.merchant || category?.name || "Entry"}
        />
        <dl className="card divide-y divide-line">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-4 py-3">
              <dt className="text-muted">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        {receiptSection}
        <p className="mt-4 text-sm text-muted">
          {user.role === "viewer"
            ? "Viewers can't change entries."
            : "This entry involves an account that isn't shared with you, so only its owner can change it."}
        </p>
      </>
    );
  }

  const cover = await getCover(t.id);
  const options = await getEntryOptions(household.id, user.id, base, {
    accountIds: [t.accountId, t.toAccountId],
    categoryId: t.categoryId,
    paidBy: t.paidBy,
    tripId: t.tripId,
    setAside: cover?.source,
  });

  return (
    <>
      <PageHeader eyebrow={`Added ${formatDate(t.createdAt.toISOString().slice(0, 10))}`} title="Edit entry" />
      {bill ? (
        <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
          Marked paid with the usual amount. If this bill was different, change the amount and save.
        </p>
      ) : null}
      {t.coversId ? (
        <Link
          href={`/transactions/${t.coversId}`}
          className="mb-4 flex items-center gap-3 rounded-xl bg-info-soft px-3.5 py-2.5 text-sm text-info hover:brightness-95"
        >
          <PiggyBank size={18} className="shrink-0" aria-hidden="true" />
          <span className="flex-1">This set money aside for a card entry. Change the amount or where it came from there.</span>
          <span className="font-semibold">Open ›</span>
        </Link>
      ) : null}
      <TransactionForm
        mode="edit"
        action={updateTransaction}
        accounts={options.accounts}
        categories={options.categories}
        members={options.members}
        trips={options.trips}
        goals={options.goals}
        setAside={options.setAside}
        baseCurrency={base}
        currencies={options.currencies}
        initial={{
          id: t.id,
          type: t.type,
          amount: t.amount,
          occurredOn: t.occurredOn,
          accountId: t.accountId,
          toAccountId: t.toAccountId ?? "",
          // Keep the saved conversions unless the amount, currency or date changes.
          toAmount: t.toAccountCurrency && t.toAccountCurrency !== t.currency ? (t.toAmount ?? "") : "",
          currency: t.currency,
          baseAmount: t.type !== "transfer" && foreign ? t.baseAmount : "",
          tripId: t.tripId ?? "",
          goalId: t.goalId ?? "",
          categoryId: t.categoryId ?? "",
          merchant: t.merchant ?? "",
          note: t.note ?? "",
          paidBy: t.paidBy,
          shared: t.visibility === "household",
          setAside: cover ? formatSource(cover.source) : "",
        }}
      />
      {receiptSection}
      <div className="mt-6">
        <Link href={t.recurringId ? "/recurring" : `/recurring/new?from=${t.id}`} className="btn-ghost">
          <Repeat size={16} aria-hidden="true" /> {t.recurringId ? "Added by a repeating bill" : "Repeat this every month"}
        </Link>
      </div>
      <DeleteTransaction id={t.id} />
    </>
  );
}
