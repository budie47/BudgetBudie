import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { TransactionForm } from "@/components/transaction-form";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { getAccountsWithBalances, getCategories, getTransaction, isUuid } from "@/lib/queries";
import { updateTransaction } from "../actions";
import { DeleteTransaction } from "./delete-transaction";

export const metadata: Metadata = { title: "Edit entry" };

export default async function EditTransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const { household } = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [t, accountRows, categoryRows] = await Promise.all([
    getTransaction(household.id, id),
    getAccountsWithBalances(household.id, true),
    getCategories(household.id, true),
  ]);
  if (!t) notFound();

  // Show active accounts and categories, plus whichever this entry already uses.
  const accountsForForm = accountRows.filter((a) => !a.archived || a.id === t.accountId);
  const categoriesForForm = categoryRows.filter((c) => !c.archived || c.id === t.categoryId);

  return (
    <>
      <PageHeader eyebrow={`Added ${formatDate(t.createdAt.toISOString().slice(0, 10))}`} title="Edit entry" />
      <TransactionForm
        mode="edit"
        action={updateTransaction}
        accounts={accountsForForm.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        categories={categoriesForForm.map((c) => ({ id: c.id, name: c.name, kind: c.kind, color: c.color }))}
        initial={{
          id: t.id,
          type: t.type,
          amount: t.amount,
          occurredOn: t.occurredOn,
          accountId: t.accountId,
          categoryId: t.categoryId ?? "",
          merchant: t.merchant ?? "",
          note: t.note ?? "",
        }}
      />
      <DeleteTransaction id={t.id} />
    </>
  );
}
