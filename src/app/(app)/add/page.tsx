import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { transactions } from "@/db/schema";
import { AsideNote } from "@/components/aside-note";
import { PageHeader } from "@/components/page-header";
import { ReceiptUpload } from "@/components/receipt-upload";
import { TransactionForm } from "@/components/transaction-form";
import { canWrite, requireUser } from "@/lib/auth";
import { isValidDate, todayIn } from "@/lib/dates";
import { isDebtType } from "@/lib/defaults";
import { getEntryOptions } from "@/lib/entry-options";
import { parseAmount } from "@/lib/money";
import { isUuid } from "@/lib/queries";
import { getActiveTrip } from "@/lib/trips";
import { createTransaction } from "../transactions/actions";

export const metadata: Metadata = { title: "Add" };

type Params = {
  type?: string;
  account?: string;
  to?: string;
  goal?: string;
  trip?: string;
  currency?: string;
  date?: string;
  saved?: string;
  aside?: string;
  amount?: string;
  return?: string;
};

export default async function AddPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { user, household } = await requireUser();
  if (!canWrite(user)) redirect("/");
  const params = await searchParams;
  const base = household.baseCurrency;
  const today = todayIn(household.timezone);
  const [options, last, activeTrip] = await Promise.all([
    getEntryOptions(household.id, user.id, base),
    db
      .select({ accountId: transactions.accountId })
      .from(transactions)
      .where(eq(transactions.createdBy, user.id))
      .orderBy(desc(transactions.createdAt))
      .limit(1),
    getActiveTrip(household.id, user.id, today),
  ]);
  const accounts = options.accounts;

  if (accounts.length === 0) {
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

  const type = params.type === "income" || params.type === "transfer" ? params.type : "expense";
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const spendable = accounts.filter((a) => a.type !== "loan");
  const goal = options.goals.find((g) => g.id === params.goal);
  let accountId =
    (params.account && byId.has(params.account) && params.account) ||
    (last[0] && byId.has(last[0].accountId) && byId.get(last[0].accountId)!.type !== "loan" && last[0].accountId) ||
    (spendable[0] ?? accounts[0]).id;
  let toAccountId = (params.to && byId.has(params.to) && params.to) || "";
  const amount = params.amount ? parseAmount(params.amount) : null;
  // Adding to a goal moves money into its account; "account" set to the goal's account means taking money out.
  const withdrawing = !!goal && params.account === goal.accountId;
  if (goal && type === "transfer" && !withdrawing) toAccountId = goal.accountId;
  if (toAccountId === accountId) accountId = spendable.find((a) => a.id !== toAccountId)?.id ?? accountId;
  // A plain transfer most often goes to savings; debts are paid from their own page.
  if (!toAccountId) {
    const others = accounts.filter((a) => a.id !== accountId);
    toAccountId = (others.find((a) => a.type === "savings") ?? others.find((a) => !isDebtType(a.type)) ?? others[0])?.id ?? "";
  }

  const trip = options.trips.find((t) => t.id === params.trip) ?? (type === "expense" && activeTrip ? options.trips.find((t) => t.id === activeTrip.id) : undefined);
  const account = byId.get(accountId)!;
  const currency =
    account.currency !== base
      ? account.currency
      : params.currency && options.currencies.includes(params.currency)
        ? params.currency
        : (trip?.currency ?? base);
  const toAccount = byId.get(toAccountId);
  const returnTo = params.return && /^\/(goals|debts|trips|accounts)(\/[0-9a-f-]{36})?$/.test(params.return) ? params.return : undefined;

  const title =
    type === "income"
      ? "Add income"
      : type === "transfer"
        ? goal && !(withdrawing && toAccount && isDebtType(toAccount.type) && params.to)
          ? withdrawing
            ? `Take from ${goal.name}`
            : `Add to ${goal.name}`
          : toAccount && isDebtType(toAccount.type) && params.to
            ? `Pay ${toAccount.name}`
            : "Transfer"
        : "Add expense";

  return (
    <>
      <PageHeader title={title} />
      {type === "expense" && !params.saved ? (
        <section className="card mb-6 flex flex-col gap-3 border-accent/40 p-4">
          <p className="text-sm">
            <b>Have a receipt?</b> <span className="text-muted">Scan it and the items are filled in for you.</span>
          </p>
          <ReceiptUpload compact />
        </section>
      ) : null}
      {params.saved ? (
        <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
          Saved. Add the next one.
        </p>
      ) : null}
      {isUuid(params.aside) ? <AsideNote householdId={household.id} userId={user.id} entryIds={[params.aside]} /> : null}
      {trip && !params.trip && type === "expense" ? (
        <p className="mb-4 rounded-xl bg-info-soft px-3.5 py-2.5 text-sm text-info">
          You&apos;re on <b>{trip.name}</b>, so new expenses are in {trip.currency} and tagged with the trip. Change either below.
        </p>
      ) : null}
      <TransactionForm
        key={params.saved ? Date.now() : "new"}
        mode="create"
        action={createTransaction}
        accounts={accounts}
        categories={options.categories}
        members={options.members}
        trips={options.trips}
        goals={options.goals}
        setAside={options.setAside}
        baseCurrency={base}
        currencies={options.currencies}
        initial={{
          type,
          amount: amount?.ok ? amount.value : "",
          occurredOn: isValidDate(params.date) ? params.date : today,
          accountId,
          toAccountId,
          toAmount: "",
          currency,
          baseAmount: "",
          tripId: trip?.id ?? "",
          goalId: goal?.id ?? "",
          categoryId: "",
          merchant: "",
          note: "",
          paidBy: user.id,
          shared: false,
          setAside: "",
          returnTo,
        }}
      />
    </>
  );
}
