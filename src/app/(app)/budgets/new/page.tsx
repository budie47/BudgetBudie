import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { canWrite, requireUser } from "@/lib/auth";
import { getCategories, getMembers } from "@/lib/queries";
import { BudgetForm } from "../budget-form";
import { createBudget } from "../actions";

export const metadata: Metadata = { title: "Add budget" };

export default async function NewBudgetPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const { user, household } = await requireUser();
  if (!canWrite(user)) redirect("/budgets");
  const { category } = await searchParams;
  const [categoryRows, members] = await Promise.all([getCategories(household.id), getMembers(household.id)]);
  return (
    <>
      <PageHeader title="Add budget" />
      <BudgetForm
        action={createBudget}
        categories={categoryRows.filter((c) => c.kind === "expense").map((c) => ({ id: c.id, name: c.name }))}
        currency={household.baseCurrency}
        initial={{ categoryId: category ?? "", amount: "", shared: false, rollover: false }}
        canChangeSharing
        hasFamily={members.length > 1}
      />
    </>
  );
}
