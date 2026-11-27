import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/form-bits";
import { PageHeader } from "@/components/page-header";
import { VisibilityPill } from "@/components/visibility-pill";
import { requireUser } from "@/lib/auth";
import { accountTypeLabel } from "@/lib/defaults";
import { formatMoney } from "@/lib/money";
import { getAccountsWithBalances, isUuid } from "@/lib/queries";
import { AccountForm } from "../account-form";
import { setAccountArchived, updateAccount } from "../actions";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, household } = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const account = (await getAccountsWithBalances(household.id, user.id, true)).find((a) => a.id === id);
  if (!account) notFound();
  const isOwner = account.ownerId === user.id;

  return (
    <>
      <PageHeader eyebrow={`Balance ${formatMoney(account.balance, account.currency)}`} title={account.name} />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Link href={`/activity?account=${account.id}&month=all`} className="btn-ghost">
          See entries
        </Link>
        <VisibilityPill visibility={account.visibility} />
      </div>

      {isOwner ? (
        <>
          <AccountForm
            action={updateAccount}
            currencyLabel={account.currency}
            initial={{
              id: account.id,
              name: account.name,
              type: account.type,
              openingBalance: account.openingBalance,
              shared: account.visibility === "household",
            }}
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
      ) : (
        <div className="card flex flex-col gap-2 p-5 text-sm">
          <p>
            <b>{account.ownerName}</b> shared this {accountTypeLabel(account.type).toLowerCase()} with the household. You can
            see its entries and add your own.
          </p>
          <p className="text-muted">Only {account.ownerName} can rename, unshare or archive it.</p>
        </div>
      )}
    </>
  );
}
