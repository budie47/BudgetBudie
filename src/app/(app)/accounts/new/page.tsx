import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { canWrite, requireUser } from "@/lib/auth";
import { AccountForm } from "../account-form";
import { createAccount } from "../actions";

export const metadata: Metadata = { title: "Add account" };

export default async function NewAccountPage() {
  const { user, household } = await requireUser();
  if (!canWrite(user)) redirect("/accounts");
  return (
    <>
      <PageHeader title="Add account" />
      <AccountForm
        action={createAccount}
        currencyLabel={household.baseCurrency}
        initial={{ name: "", type: "bank", openingBalance: "", shared: false }}
      />
    </>
  );
}
