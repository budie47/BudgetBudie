import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { accounts } from "@/db/schema";
import { SubmitButton } from "@/components/form-bits";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import { getAccountsWithBalances, isUuid } from "@/lib/queries";
import { AccountForm } from "../account-form";
import { setAccountArchived, updateAccount } from "../actions";

export const metadata: Metadata = { title: "Edit account" };

export default async function EditAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { household } = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [account] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, id), eq(accounts.householdId, household.id)))
    .limit(1);
  if (!account) notFound();
  const balance = (await getAccountsWithBalances(household.id, true)).find((a) => a.id === id);

  return (
    <>
      <PageHeader eyebrow={`Balance ${formatMoney(balance?.balance ?? "0", account.currency)}`} title={account.name} />
      <div className="mb-6 flex flex-wrap gap-2">
        <Link href={`/activity?account=${account.id}&month=all`} className="btn-ghost">
          See entries
        </Link>
      </div>
      <AccountForm
        action={updateAccount}
        currencyLabel={account.currency}
        initial={{ id: account.id, name: account.name, type: account.type, openingBalance: account.openingBalance }}
      />
      <form action={setAccountArchived} className="mt-8 flex flex-col gap-3 border-t border-line pt-6">
        <input type="hidden" name="id" value={account.id} />
        <input type="hidden" name="archived" value={account.archived ? "0" : "1"} />
        <p className="text-sm text-muted">
          {account.archived
            ? "This account is archived. Restore it to use it for new entries."
            : "Archive an account you no longer use. Its entries stay in your history."}
        </p>
        <SubmitButton className={account.archived ? "btn-ghost self-start" : "btn-danger self-start"}>
          {account.archived ? "Restore account" : "Archive account"}
        </SubmitButton>
      </form>
    </>
  );
}
