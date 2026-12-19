import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { recurring } from "@/db/schema";
import { SubmitButton } from "@/components/form-bits";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { getEntryOptions } from "@/lib/entry-options";
import { getMembers, isUuid } from "@/lib/queries";
import { RecurringForm } from "../recurring-form";
import { deleteRecurring, setRecurringActive, updateRecurring } from "../actions";

export const metadata: Metadata = { title: "Bill" };

export default async function RecurringPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, household } = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // Only the person who set up a bill can open it to change it.
  const [bill] = await db
    .select()
    .from(recurring)
    .where(and(eq(recurring.id, id), eq(recurring.householdId, household.id), eq(recurring.ownerId, user.id)))
    .limit(1);
  if (!bill) notFound();
  const base = household.baseCurrency;
  const [options, members] = await Promise.all([
    getEntryOptions(household.id, user.id, base, { accountIds: [bill.accountId, bill.toAccountId], categoryId: bill.categoryId }),
    getMembers(household.id),
  ]);

  return (
    <>
      <PageHeader eyebrow={bill.active ? `Next due ${formatDate(bill.nextDate)}` : "Paused"} title={bill.name} />
      <div className="mb-5 flex flex-wrap gap-2">
        <Link href={`/activity?q=${encodeURIComponent(bill.merchant ?? bill.name)}&month=all`} className="btn-ghost">
          See past entries
        </Link>
      </div>
      <RecurringForm
        action={updateRecurring}
        accounts={options.accounts}
        categories={options.categories}
        goals={options.goals}
        currencies={options.currencies}
        baseCurrency={base}
        hasFamily={members.length > 1}
        initial={{
          id: bill.id,
          name: bill.name,
          type: bill.type,
          amount: bill.amount,
          currency: bill.currency,
          accountId: bill.accountId,
          toAccountId: bill.toAccountId ?? "",
          goalId: bill.goalId ?? "",
          categoryId: bill.categoryId ?? "",
          merchant: bill.merchant ?? "",
          frequency: bill.frequency,
          every: String(bill.every),
          nextDate: bill.nextDate,
          endDate: bill.endDate ?? "",
          autoAdd: bill.autoAdd,
          shared: bill.visibility === "household",
        }}
      />
      <div className="mt-8 flex flex-col gap-3 border-t border-line pt-6">
        <form action={setRecurringActive} className="flex flex-col gap-2">
          <input type="hidden" name="id" value={bill.id} />
          <input type="hidden" name="active" value={bill.active ? "0" : "1"} />
          <p className="text-sm text-muted">
            {bill.active ? "Pause it if it's on hold. Nothing is added while paused." : "Resume to add it and remind you again."}
          </p>
          <SubmitButton className="btn-ghost self-start">{bill.active ? "Pause" : "Resume"}</SubmitButton>
        </form>
        <form action={deleteRecurring} className="flex flex-col gap-2">
          <input type="hidden" name="id" value={bill.id} />
          <p className="text-sm text-muted">Deleting keeps the entries it already added.</p>
          <SubmitButton className="btn-danger self-start">Delete</SubmitButton>
        </form>
      </div>
    </>
  );
}
