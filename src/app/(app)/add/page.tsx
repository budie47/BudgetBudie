import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { transactions } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { TransactionForm } from "@/components/transaction-form";
import { requireUser } from "@/lib/auth";
import { isValidDate, todayIn } from "@/lib/dates";
import { getAccountsWithBalances, getCategories } from "@/lib/queries";
import { createTransaction } from "../transactions/actions";

export const metadata: Metadata = { title: "Add" };

export default async function AddPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; account?: string; date?: string; saved?: string }>;
}) {
  const { household } = await requireUser();
  const params = await searchParams;
  const [accountRows, categoryRows, last] = await Promise.all([
    getAccountsWithBalances(household.id),
    getCategories(household.id),
    db
      .select({ accountId: transactions.accountId })
      .from(transactions)
      .where(eq(transactions.householdId, household.id))
      .orderBy(desc(transactions.createdAt))
      .limit(1),
  ]);

  if (accountRows.length === 0) {
    return (
      <>
        <PageHeader title="Add" />
        <div className="card flex flex-col gap-3 p-5">
          <p>You need at least one account before adding entries.</p>
          <Link href="/accounts/new" className="btn-primary self-start">
            Add an account
          </Link>
        </div>
      </>
    );
  }

  const accountIds = new Set(accountRows.map((a) => a.id));
  const accountId =
    (params.account && accountIds.has(params.account) && params.account) ||
    (last[0] && accountIds.has(last[0].accountId) && last[0].accountId) ||
    accountRows[0].id;

  return (
    <>
      <PageHeader title={params.type === "income" ? "Add income" : "Add expense"} />
      {params.saved ? (
        <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
          Saved. Add the next one.
        </p>
      ) : null}
      <TransactionForm
        key={params.saved ? Date.now() : "new"}
        mode="create"
        action={createTransaction}
        accounts={accountRows.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        categories={categoryRows.map((c) => ({ id: c.id, name: c.name, kind: c.kind, color: c.color }))}
        initial={{
          type: params.type === "income" ? "income" : "expense",
          amount: "",
          occurredOn: isValidDate(params.date) ? params.date : todayIn(household.timezone),
          accountId,
          categoryId: "",
          merchant: "",
          note: "",
        }}
      />
    </>
  );
}
