import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { canWrite, requireUser } from "@/lib/auth";
import { nextOccurrence, todayIn } from "@/lib/dates";
import { getEntryOptions } from "@/lib/entry-options";
import { getMembers, getTransactionFor, isUuid } from "@/lib/queries";
import { RecurringForm } from "../recurring-form";
import { createRecurring } from "../actions";

export const metadata: Metadata = { title: "Add bill" };

export default async function NewRecurringPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const { user, household } = await requireUser();
  if (!canWrite(user)) redirect("/recurring");
  const params = await searchParams;
  const base = household.baseCurrency;
  const [options, members, from] = await Promise.all([
    getEntryOptions(household.id, user.id, base),
    getMembers(household.id),
    isUuid(params.from) ? getTransactionFor(household.id, user.id, params.from) : Promise.resolve(null),
  ]);
  const accounts = options.accounts;
  const today = todayIn(household.timezone);
  // "Repeat this" from an entry starts a month after it, keeping its day.
  const start = from ? nextOccurrence(from.occurredOn, "monthly", 1, Number(from.occurredOn.slice(8, 10))) : today;
  const toDebt = params.to && accounts.some((a) => a.id === params.to) ? params.to : "";
  const spendable = accounts.find((a) => a.type !== "loan");

  return (
    <>
      <PageHeader eyebrow="Bills and repeats" title={from ? "Repeat this entry" : "Add a bill or repeat"} />
      <RecurringForm
        action={createRecurring}
        accounts={accounts}
        categories={options.categories}
        goals={options.goals}
        currencies={options.currencies}
        baseCurrency={base}
        hasFamily={members.length > 1}
        initial={{
          name: from ? (from.merchant ?? (from.type === "transfer" ? `To ${from.toAccountName}` : "")) : "",
          type: from?.type ?? (toDebt ? "transfer" : "expense"),
          amount: from?.amount ?? "",
          currency: from?.currency ?? base,
          accountId: (from?.accountVisible ? from.accountId : null) ?? spendable?.id ?? accounts[0]?.id ?? "",
          toAccountId: from?.toAccountId ?? toDebt,
          goalId: from?.goalId ?? "",
          categoryId: from?.categoryId ?? "",
          merchant: from?.merchant ?? "",
          frequency: "monthly",
          every: "1",
          nextDate: start < today ? today : start,
          endDate: "",
          autoAdd: false,
          shared: from ? from.visibility === "household" : false,
        }}
      />
    </>
  );
}
