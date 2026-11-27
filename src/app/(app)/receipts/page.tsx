import { and, desc, eq, inArray } from "drizzle-orm";
import { AlertTriangle, CheckCircle2, Loader2, ScanLine } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { receipts, transactions } from "@/db/schema";
import { AutoRefresh } from "@/components/auto-refresh";
import { PageHeader } from "@/components/page-header";
import { ReceiptUpload } from "@/components/receipt-upload";
import { canWrite, requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatMoney, sumAmounts } from "@/lib/money";
import { receiptVisibleTo, type ReceiptDraft } from "@/lib/receipts";

export const metadata: Metadata = { title: "Receipts" };

export default async function ReceiptsPage({ searchParams }: { searchParams: Promise<{ uploaded?: string; discarded?: string }> }) {
  const { user, household } = await requireUser();
  const params = await searchParams;
  const rows = await db
    .select()
    .from(receipts)
    .where(and(eq(receipts.householdId, household.id), receiptVisibleTo(user.id)))
    .orderBy(desc(receipts.createdAt))
    .limit(200);

  const savedIds = rows.filter((r) => r.status === "saved").map((r) => r.id);
  const totals = savedIds.length
    ? await db
        .select({ receiptId: transactions.receiptId, amount: transactions.amount, currency: transactions.currency, merchant: transactions.merchant, occurredOn: transactions.occurredOn })
        .from(transactions)
        .where(inArray(transactions.receiptId, savedIds))
    : [];

  const pending = rows.filter((r) => r.uploadedBy === user.id && (r.status === "queued" || r.status === "reading"));
  const review = rows.filter((r) => r.uploadedBy === user.id && (r.status === "ready" || r.status === "failed"));
  const saved = rows.filter((r) => r.status === "saved");

  return (
    <>
      {pending.length ? <AutoRefresh /> : null}
      <PageHeader title="Receipts" />
      {params.uploaded ? (
        <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
          Uploaded. Each receipt is read on your server and will appear under &quot;Ready to review&quot;.
        </p>
      ) : null}
      {params.discarded ? (
        <p role="status" className="mb-4 rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm font-medium">
          Receipt discarded.
        </p>
      ) : null}

      {canWrite(user) ? (
        <section className="card mb-6 flex flex-col gap-3 p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <ScanLine size={20} className="text-accent" aria-hidden="true" /> Scan a receipt
          </h2>
          <p className="text-sm text-muted">
            Photos and PDFs are read on your own server, in English or Bahasa Melayu. Nothing is sent anywhere else.
          </p>
          <ReceiptUpload />
        </section>
      ) : null}

      {pending.length ? (
        <section className="mb-6">
          <h2 className="mb-2 px-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">Reading</h2>
          <ul className="card divide-y divide-line">
            {pending.map((r) => (
              <li key={r.id}>
                <Link href={`/receipts/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                  <Loader2 size={18} className="animate-spin text-accent" aria-hidden="true" />
                  <span className="flex-1">{r.status === "queued" ? "Waiting in the queue" : "Reading…"}</span>
                  <span className="text-sm text-muted">{formatDate(r.createdAt.toISOString().slice(0, 10))}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {review.length ? (
        <section className="mb-6">
          <h2 className="mb-2 px-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">Ready to review</h2>
          <ul className="card divide-y divide-line">
            {review.map((r) => {
              const draft = r.draft as ReceiptDraft | null;
              return (
                <li key={r.id}>
                  <Link href={`/receipts/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                    {r.status === "failed" ? (
                      <AlertTriangle size={18} className="text-bad" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 size={18} className={draft?.check.matches ? "text-accent" : "text-warn"} aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">
                        {r.status === "failed" ? "Couldn't read this one" : (draft?.merchant ?? "Receipt")}
                      </span>
                      <span className="block truncate text-sm text-muted">
                        {r.status === "failed"
                          ? (r.error ?? "")
                          : `${draft?.items.length ?? 0} items${draft?.check.matches ? "" : " · totals need a check"}`}
                      </span>
                    </span>
                    {draft?.total ? <span className="tabular font-semibold">{formatMoney(draft.total, draft.currency)}</span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section>
        <h2 className="mb-2 px-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">Saved receipts</h2>
        {saved.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {saved.map((r) => {
              const entries = totals.filter((t) => t.receiptId === r.id);
              return (
                <li key={r.id}>
                  <Link href={`/receipts/${r.id}`} className="card block overflow-hidden transition hover:border-accent">
                    {r.mimeType === "application/pdf" ? (
                      <div className="grid aspect-[3/4] place-items-center bg-surface-2 text-sm font-semibold text-muted">PDF</div>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/receipts/${r.id}/file`} alt="" loading="lazy" className="aspect-[3/4] w-full bg-surface-2 object-cover" />
                    )}
                    <div className="p-3">
                      <p className="truncate text-sm font-semibold">{entries[0]?.merchant ?? "Receipt"}</p>
                      <p className="tabular text-sm text-muted">
                        {entries.length ? formatMoney(sumAmounts(entries.map((e) => e.amount)), entries[0].currency) : ""}
                        {entries[0] ? ` · ${formatDate(entries[0].occurredOn)}` : ""}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="card p-5 text-sm text-muted">Saved receipts appear here, linked to their expenses.</p>
        )}
      </section>
    </>
  );
}
