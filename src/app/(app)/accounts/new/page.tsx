import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { AccountForm } from "../account-form";
import { createAccount } from "../actions";

export const metadata: Metadata = { title: "Add account" };

export default async function NewAccountPage() {
  const { household } = await requireUser();
  return (
    <>
      <PageHeader title="Add account" />
      <AccountForm
        action={createAccount}
        currencyLabel={household.baseCurrency}
        initial={{ name: "", type: "bank", openingBalance: "" }}
      />
    </>
  );
}
