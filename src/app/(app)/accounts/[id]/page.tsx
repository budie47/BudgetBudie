import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DebtCard } from "@/components/debt-card";
import { SubmitButton } from "@/components/form-bits";
import { PageHeader } from "@/components/page-header";
import { VisibilityPill } from "@/components/visibility-pill";
import { canWrite, requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/dates";
import { getDebts } from "@/lib/debts";
import { accountTypeLabel, CURRENCIES, isDebtType } from "@/lib/defaults";
import { formatMoney, subtractAmounts } from "@/lib/money";
import { getAccountsWithBalances, isUuid } from "@/lib/queries";
import { AccountForm } from "../account-form";
import { setAccountArchived, updateAccount } from "../actions";
import { BalanceForm } from "../balance-form";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, household } = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const account = (await getAccountsWithBalances(household.id, user.id, true)).find((a) => a.id === id);
  if (!account) notFound();
  const isOwner = account.ownerId === user.id;
  const debt = isDebtType(account.type);
  const base = household.baseCurrency;
  const debtStatus = debt && !account.archived ? (await getDebts(household.id, user.id, todayIn(household.timezone))).find((d) => d.id === id) : null;
  const owed = debt ? subtractAmounts("0", account.balance) : account.balance;

  return (
    <>
      <PageHeader
        eyebrow={debt ? `${formatMoney(owed, account.currency)} owed` : `Balance ${formatMoney(account.balance, account.currency)}`}
        title={account.name}
      />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Link href={`/activity?account=${account.id}&month=all`} className="btn-ghost">
          See entries
        </Link>
        {canWrite(user) && !account.archived ? (
          <Link href={`/add?type=transfer&${debt ? "to" : "account"}=${account.id}`} className="btn-ghost">
            {debt ? "Record a payment" : "Transfer money"}
          </Link>
        ) : null}
        <VisibilityPill visibility={account.visibility} />
      </div>

      {debtStatus ? (
        <div className="mb-6">
          <DebtCard d={debtStatus} canPay={false} />
        </div>
      ) : null}

      {isOwner ? (
        <>
          <AccountForm
            action={updateAccount}
            currencies={[base, ...CURRENCIES.filter((c) => c !== base)]}
            canChangeCurrency={account.transactionCount === 0}
            initial={{
              id: account.id,
              name: account.name,
              type: account.type,
              currency: account.currency,
              openingBalance: debt ? subtractAmounts("0", account.openingBalance) : account.openingBalance,
              shared: account.visibility === "household",
              debtKind: account.debtKind ?? "",
              originalAmount: account.originalAmount ?? "",
              interestRate: account.interestRate ? String(Number(account.interestRate)) : "",
              monthlyPayment: account.monthlyPayment ?? "",
              dueDay: account.dueDay ? String(account.dueDay) : "",
              returnTo: debt ? "/debts" : undefined,
            }}
          />
          {account.transactionCount > 0 ? (
            <div className="mt-6">
              <BalanceForm
                id={account.id}
                current={owed}
                label={debt ? `Amount owed today (${account.currency})` : `Balance today (${account.currency})`}
                hint={
                  debt
                    ? "Match your latest statement, for example after interest or charges were added. This doesn't add an entry or count as spending."
                    : "Match what the bank shows. This adjusts the starting balance and doesn't add an entry."
                }
              />
            </div>
          ) : null}
          <form action={setAccountArchived} className="mt-8 flex flex-col gap-3 border-t border-line pt-6">
            <input type="hidden" name="id" value={account.id} />
            <input type="hidden" name="archived" value={account.archived ? "0" : "1"} />
            <p className="text-sm text-muted">
              {account.archived
                ? "This account is archived. Restore it to use it for new entries."
                : debt
                  ? "Archive a debt once it's paid off. Its payments stay in your history."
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
