import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { categories, users } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { TransactionForm } from "@/components/transaction-form";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { canEditTransaction, getAccountsWithBalances, getCategories, getMembers, getTransactionFor, isUuid } from "@/lib/queries";
import { updateTransaction } from "../actions";
import { DeleteTransaction } from "./delete-transaction";

export const metadata: Metadata = { title: "Entry" };

export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, household } = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const t = await getTransactionFor(household.id, user.id, id);
  if (!t) notFound();

  if (!canEditTransaction(t, user.id, user.role)) {
    const [[category], [payer], [creator]] = await Promise.all([
      t.categoryId ? db.select().from(categories).where(eq(categories.id, t.categoryId)).limit(1) : Promise.resolve([]),
      db.select({ name: users.name }).from(users).where(eq(users.id, t.paidBy)).limit(1),
      db.select({ name: users.name }).from(users).where(eq(users.id, t.createdBy)).limit(1),
    ]);
    const rows: [string, string][] = [
      ["Amount", `${t.type === "income" ? "+" : "−"}${formatMoney(t.amount, t.currency)}`],
      ["Type", t.type === "income" ? "Income" : "Expense"],
      ["Date", formatDate(t.occurredOn)],
      ["Category", category?.name ?? "None"],
      ["Account", t.accountName],
      [t.type === "income" ? "Received by" : "Paid by", payer?.name ?? ""],
      ["Shop or payee", t.merchant ?? "—"],
      ["Note", t.note ?? "—"],
      ["Added by", creator?.name ?? ""],
    ];
    return (
      <>
        <PageHeader eyebrow="Shared with you" title={t.merchant || category?.name || "Entry"} />
        <dl className="card divide-y divide-line">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-4 py-3">
              <dt className="text-muted">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-sm text-muted">Only the person who added this entry can change it.</p>
      </>
    );
  }

  const [accountRows, categoryRows, members] = await Promise.all([
    getAccountsWithBalances(household.id, user.id, true),
    getCategories(household.id, true),
    getMembers(household.id, true),
  ]);
  // Show active accounts, categories and members, plus whichever this entry already uses.
  const accountsForForm = accountRows.filter((a) => !a.archived || a.id === t.accountId);
  const categoriesForForm = categoryRows.filter((c) => !c.archived || c.id === t.categoryId);
  const membersForForm = members.filter((m) => (!m.disabled && m.role !== "viewer") || m.id === t.paidBy || m.id === user.id);

  return (
    <>
      <PageHeader eyebrow={`Added ${formatDate(t.createdAt.toISOString().slice(0, 10))}`} title="Edit entry" />
      <TransactionForm
        mode="edit"
        action={updateTransaction}
        accounts={accountsForForm.map((a) => ({
          id: a.id,
          name: a.name,
          currency: a.currency,
          shared: a.visibility === "household",
        }))}
        categories={categoriesForForm.map((c) => ({ id: c.id, name: c.name, kind: c.kind, color: c.color }))}
        members={membersForForm.map((m) => ({ id: m.id, name: m.name }))}
        initial={{
          id: t.id,
          type: t.type,
          amount: t.amount,
          occurredOn: t.occurredOn,
          accountId: t.accountId,
          categoryId: t.categoryId ?? "",
          merchant: t.merchant ?? "",
          note: t.note ?? "",
          paidBy: t.paidBy,
          shared: t.visibility === "household",
        }}
      />
      <DeleteTransaction id={t.id} />
    </>
  );
}
