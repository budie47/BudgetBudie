import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { canWrite, requireUser } from "@/lib/auth";
import { CATEGORY_COLORS, isDebtType } from "@/lib/defaults";
import { getAccountsWithBalances, getMembers } from "@/lib/queries";
import { GoalForm } from "../goal-form";
import { createGoal } from "../actions";

export const metadata: Metadata = { title: "Add goal" };

export default async function NewGoalPage() {
  const { user, household } = await requireUser();
  if (!canWrite(user)) redirect("/goals");
  const [accountRows, members] = await Promise.all([getAccountsWithBalances(household.id, user.id), getMembers(household.id)]);
  const accounts = accountRows.filter((a) => !isDebtType(a.type));
  const preferred = accounts.find((a) => a.type === "savings") ?? accounts[0];
  return (
    <>
      <PageHeader eyebrow="Savings" title="Add goal" />
      {accounts.length ? (
        <GoalForm
          action={createGoal}
          accounts={accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
          hasFamily={members.length > 1}
          initial={{
            name: "",
            targetAmount: "",
            startingAmount: "",
            targetDate: "",
            accountId: preferred?.id ?? "",
            color: CATEGORY_COLORS[4],
            shared: false,
          }}
        />
      ) : (
        <p className="card p-5">
          Add the account you save into first. <Link href="/accounts/new" className="font-semibold text-accent">Add account</Link>
        </p>
      )}
    </>
  );
}
