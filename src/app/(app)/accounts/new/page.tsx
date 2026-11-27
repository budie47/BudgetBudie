import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { canWrite, requireUser } from "@/lib/auth";
import { ACCOUNT_TYPES, CURRENCIES } from "@/lib/defaults";
import { AccountForm } from "../account-form";
import { createAccount } from "../actions";

export const metadata: Metadata = { title: "Add account" };

export default async function NewAccountPage({ searchParams }: { searchParams: Promise<{ type?: string; return?: string }> }) {
  const { user, household } = await requireUser();
  if (!canWrite(user)) redirect("/accounts");
  const params = await searchParams;
  const type = ACCOUNT_TYPES.some((t) => t.value === params.type) ? params.type! : "bank";
  const base = household.baseCurrency;
  return (
    <>
      <PageHeader title={type === "loan" ? "Add debt" : "Add account"} />
      <AccountForm
        action={createAccount}
        currencies={[base, ...CURRENCIES.filter((c) => c !== base)]}
        canChangeCurrency
        initial={{
          name: "",
          type,
          currency: base,
          openingBalance: "",
          shared: false,
          debtKind: "",
          originalAmount: "",
          interestRate: "",
          monthlyPayment: "",
          dueDay: "",
          returnTo: params.return === "/debts" || params.return === "/goals" ? params.return : undefined,
        }}
      />
    </>
  );
}
