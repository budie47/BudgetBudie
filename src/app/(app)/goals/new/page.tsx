import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { canWrite, requireUser } from "@/lib/auth";
import { isValidDate } from "@/lib/dates";
import { CATEGORY_COLORS, isDebtType } from "@/lib/defaults";
import { parseAmount } from "@/lib/money";
import { getAccountsWithBalances, getMembers } from "@/lib/queries";
import { getCardsWithoutPot } from "@/lib/pots";
import { GoalForm } from "../goal-form";
import { createGoal } from "../actions";

export const metadata: Metadata = { title: "Add pot" };

// "Make this a savings goal" from Can I afford it? fills in the form; nothing
// is saved until the person presses Add pot. "card" starts a pot that pays that card.
type Params = { name?: string; target?: string; date?: string; emergency?: string; card?: string };

export default async function NewGoalPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { user, household } = await requireUser();
  const params = await searchParams;
  const target = params.target ? parseAmount(params.target) : null;
  if (!canWrite(user)) redirect("/goals");
  const [accountRows, members, cards] = await Promise.all([
    getAccountsWithBalances(household.id, user.id),
    getMembers(household.id),
    getCardsWithoutPot(household.id, user.id),
  ]);
  const card = cards.find((c) => c.id === params.card);
  const accounts = accountRows.filter((a) => !isDebtType(a.type));
  const preferred = accounts.find((a) => a.type === "savings") ?? accounts[0];
  return (
    <>
      <PageHeader eyebrow="Pots" title="Add pot" />
      {accounts.length ? (
        <GoalForm
          action={createGoal}
          accounts={accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
          cards={cards}
          hasFamily={members.length > 1}
          initial={{
            name: (params.name ?? (card ? `${card.name} payment` : "")).trim().slice(0, 60),
            targetAmount: target?.ok ? target.value : "",
            startingAmount: "",
            targetDate: isValidDate(params.date) ? params.date : "",
            accountId: preferred?.id ?? "",
            color: CATEGORY_COLORS[4],
            shared: false,
            emergencyFund: params.emergency === "1",
            cardAccountId: card?.id ?? "",
            cardPayDay: "1",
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
