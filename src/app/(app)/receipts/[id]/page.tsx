import { and, asc, eq, inArray } from "drizzle-orm";
import { Loader2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { categories, lineItems, transactions } from "@/db/schema";
import { AsideNote } from "@/components/aside-note";
import { AutoRefresh } from "@/components/auto-refresh";
import { SubmitButton } from "@/components/form-bits";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { formatDate, todayIn } from "@/lib/dates";
import { formatMoney, toFixed2 } from "@/lib/money";
import { CURRENCIES } from "@/lib/defaults";
import { getSetAsideOptions } from "@/lib/pots";
import { getAccountsWithBalances, getCategories, getMembers, isUuid, transactionVisibleTo } from "@/lib/queries";
import { getActiveTrip, getTripOptions } from "@/lib/trips";
import { getVisibleReceipt, type ReceiptDraft } from "@/lib/receipts";
import { accounts } from "@/db/schema";
import { discardReceipt, rereadReceipt } from "../actions";
import { ReviewForm } from "./review-form";

export const metadata: Metadata = { title: "Receipt" };

function ReceiptImage({ id, mime }: { id: string; mime: string }) {
  const src = `/api/receipts/${id}/file`;
  if (mime === "application/pdf") {
    return (
      <a href={src} target="_blank" rel="noreferrer" className="card flex h-40 items-center justify-center p-4 text-sm font-semibold text-accent">
        Open the PDF receipt
      </a>
    );
  }
  return (
    <a href={src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl border border-line bg-surface">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Receipt photo" className="max-h-[45vh] w-full object-contain lg:max-h-[80vh]" />
    </a>
  );
}

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { user, household } = await requireUser();
  const { id } = await params;
  const { saved } = await searchParams;
  if (!isUuid(id)) notFound();
  const receipt = await getVisibleReceipt(household.id, user.id, id);
  if (!receipt) notFound();
  const mine = receipt.uploadedBy === user.id;

  if (receipt.status === "queued" || receipt.status === "reading") {
    return (
      <>
        <AutoRefresh />
        <PageHeader eyebrow="Receipt" title="Reading your receipt…" />
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="card flex flex-col gap-3 p-5">
            <p className="flex items-center gap-2 font-semibold">
              <Loader2 size={18} className="animate-spin text-accent" aria-hidden="true" />
              {receipt.status === "queued" ? "Waiting in the queue" : "Reading the text on your server"}
            </p>
            <p className="text-sm text-muted">
              This usually takes under a minute. You can leave this page; the receipt will wait for you under Receipts.
            </p>
            <Link href="/" className="btn-ghost self-start">
              Back to Home
            </Link>
          </div>
          <ReceiptImage id={receipt.id} mime={receipt.mimeType} />
        </div>
      </>
    );
  }

  if (receipt.status === "saved") {
    const entries = await db
      .select({ t: transactions, categoryName: categories.name })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(and(eq(transactions.receiptId, receipt.id), transactionVisibleTo(user.id)))
      .orderBy(asc(transactions.createdAt));
    const items = entries.length
      ? await db
          .select()
          .from(lineItems)
          .where(inArray(lineItems.transactionId, entries.map((e) => e.t.id)))
          .orderBy(asc(lineItems.sortOrder))
      : [];
    return (
      <>
        <PageHeader eyebrow={entries[0] ? formatDate(entries[0].t.occurredOn) : "Receipt"} title={entries[0]?.t.merchant ?? "Receipt"} />
        {saved ? (
          <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
            Saved{entries.length > 1 ? ` as ${entries.length} entries, one per category` : ""}.
          </p>
        ) : null}
        {saved ? <AsideNote householdId={household.id} userId={user.id} entryIds={entries.map((e) => e.t.id)} /> : null}
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-4">
            {entries.map(({ t, categoryName }) => (
              <section key={t.id} className="card flex flex-col gap-2 p-4">
                <Link href={`/transactions/${t.id}`} className="flex items-baseline justify-between gap-3 hover:underline">
                  <span className="font-bold">{categoryName ?? "No category"}</span>
                  <span className="tabular font-bold">{formatMoney(t.amount, t.currency)}</span>
                </Link>
                <ul className="flex flex-col gap-1 text-sm">
                  {items
                    .filter((i) => i.transactionId === t.id)
                    .map((i) => (
                      <li key={i.id} className="flex justify-between gap-3">
                        <span className="text-muted">
                          {i.name}
                          {i.quantity && Number(i.quantity) !== 1 ? ` × ${Number(i.quantity)}` : ""}
                        </span>
                        <span className="tabular">{toFixed2(i.amount)}</span>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </div>
          <ReceiptImage id={receipt.id} mime={receipt.mimeType} />
        </div>
      </>
    );
  }

  // Ready to review, or failed.
  const draft = receipt.draft as ReceiptDraft | null;
  if (!mine) notFound();
  const base = household.baseCurrency;
  const [allAccounts, categoryRows, members, tripRows, activeTrip] = await Promise.all([
    getAccountsWithBalances(household.id, user.id),
    getCategories(household.id),
    getMembers(household.id),
    getTripOptions(household.id, user.id),
    getActiveTrip(household.id, user.id, draft?.date ?? todayIn(household.timezone)),
  ]);
  const setAside = await getSetAsideOptions(household.id, user.id, todayIn(household.timezone), { accounts: allAccounts });
  const accountRows = allAccounts.filter((a) => a.type !== "loan");
  // The receipt's currency, or the trip's when the receipt doesn't print one.
  const currency = draft?.currency || activeTrip?.currency || base;
  const cashLike = accountRows.find((a) => a.type === "cash" && a.currency === currency) ?? accountRows.find((a) => a.type === "cash");
  const sameCurrency = accountRows.find((a) => a.currency === currency && currency !== base);
  const defaultAccount =
    (draft?.payment === "cash" && cashLike ? cashLike : (sameCurrency ?? accountRows.find((a) => a.currency === base) ?? accountRows[0]))?.id ?? "";

  return (
    <>
      <PageHeader
        eyebrow={receipt.status === "failed" ? "Couldn't read this receipt" : `Read in ${Math.max(1, Math.round((receipt.readMs ?? 0) / 1000))} s · check before saving`}
        title="Review receipt"
      />
      {receipt.status === "failed" ? (
        <p role="alert" className="mb-4 rounded-xl bg-bad-soft px-3.5 py-2.5 text-sm text-bad">
          {receipt.error ?? "Something went wrong."} You can read it again, or type the items in below.
        </p>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="order-2 lg:order-1">
          {accountRows.length ? (
            <ReviewForm
              receiptId={receipt.id}
              userId={user.id}
              defaultAccountId={defaultAccount}
              accounts={accountRows.map((a) => ({ id: a.id, name: a.name, shared: a.visibility === "household", currency: a.currency, type: a.type }))}
              setAside={setAside}
              categories={categoryRows.filter((c) => c.kind === "expense").map((c) => ({ id: c.id, name: c.name }))}
              members={members.filter((m) => m.role !== "viewer").map((m) => ({ id: m.id, name: m.name }))}
              trips={tripRows.map((t) => ({ id: t.id, name: t.name, currency: t.currency }))}
              defaultTripId={activeTrip?.id ?? ""}
              baseCurrency={base}
              currencies={[base, ...CURRENCIES.filter((c) => c !== base)]}
              draft={{
                merchant: draft?.merchant ?? "",
                date: draft?.date ?? todayIn(household.timezone),
                currency,
                items: (draft?.items ?? []).map((i) => ({
                  name: i.name,
                  raw: i.raw,
                  qty: i.qty,
                  amount: i.amount,
                  categoryId: i.categoryId ?? "",
                  uncertain: i.uncertain,
                })),
                tax: draft?.tax ?? "",
                taxIncluded: draft?.taxIncluded ?? false,
                serviceCharge: draft?.serviceCharge ?? "",
                discount: draft?.discount ?? "",
                rounding: draft?.rounding ?? "",
                total: draft?.total ?? draft?.check?.computed ?? "",
              }}
            />
          ) : (
            <p className="card p-5">
              Add an account first. <Link href="/accounts/new" className="font-semibold text-accent">Add account</Link>
            </p>
          )}
        </div>
        <div className="order-1 flex flex-col gap-3 lg:order-2">
          <ReceiptImage id={receipt.id} mime={receipt.mimeType} />
          <div className="flex flex-wrap gap-2">
            <form action={rereadReceipt}>
              <input type="hidden" name="id" value={receipt.id} />
              <SubmitButton className="btn-ghost">Read again</SubmitButton>
            </form>
            <form action={discardReceipt}>
              <input type="hidden" name="id" value={receipt.id} />
              <SubmitButton className="btn-ghost text-bad">Discard</SubmitButton>
            </form>
          </div>
        </div>
      </div>
    </>
  );
}
