import { and, eq, or } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db";
import { budgets, users } from "@/db/schema";
import { SubmitButton } from "@/components/form-bits";
import { PageHeader } from "@/components/page-header";
import { canWrite, requireUser } from "@/lib/auth";
import { getCategories, getMembers, isUuid } from "@/lib/queries";
import { BudgetForm } from "../budget-form";
import { deleteBudget, updateBudget } from "../actions";

export const metadata: Metadata = { title: "Edit budget" };

export default async function EditBudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, household } = await requireUser();
  if (!canWrite(user)) redirect("/budgets");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [row] = await db
    .select({ budget: budgets, ownerName: users.name })
    .from(budgets)
    .innerJoin(users, eq(users.id, budgets.ownerId))
    .where(
      and(
        eq(budgets.id, id),
        eq(budgets.householdId, household.id),
        eq(budgets.archived, false),
        or(eq(budgets.ownerId, user.id), eq(budgets.visibility, "household")),
      ),
    )
    .limit(1);
  if (!row) notFound();
  const b = row.budget;
  const [categoryRows, members] = await Promise.all([getCategories(household.id, true), getMembers(household.id)]);
  const isOwner = b.ownerId === user.id;

  return (
    <>
      <PageHeader eyebrow={isOwner ? "Your budget" : `Shared by ${row.ownerName}`} title="Edit budget" />
      <BudgetForm
        action={updateBudget}
        categories={categoryRows
          .filter((c) => c.kind === "expense" && (!c.archived || c.id === b.categoryId))
          .map((c) => ({ id: c.id, name: c.name }))}
        currency={household.baseCurrency}
        initial={{ id: b.id, categoryId: b.categoryId, amount: b.amount, shared: b.visibility === "household", rollover: b.rollover }}
        canChangeSharing={isOwner}
        hasFamily={members.length > 1}
      />
      <form action={deleteBudget} className="mt-8 flex flex-col gap-3 border-t border-line pt-6">
        <input type="hidden" name="id" value={b.id} />
        <p className="text-sm text-muted">Removing a budget doesn&apos;t delete any entries.</p>
        <SubmitButton className="btn-danger self-start" pendingText="Removing…">
          Remove budget
        </SubmitButton>
      </form>
    </>
  );
}
