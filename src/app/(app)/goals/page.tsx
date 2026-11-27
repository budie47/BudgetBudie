import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { GoalCard } from "@/components/goal-card";
import { PageHeader } from "@/components/page-header";
import { PlanTabs } from "@/components/plan-tabs";
import { canWrite, requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/dates";
import { getGoals } from "@/lib/goals";
import { formatMoney, sumAmounts } from "@/lib/money";

export const metadata: Metadata = { title: "Savings goals" };

export default async function GoalsPage() {
  const { user, household } = await requireUser();
  const today = todayIn(household.timezone);
  const all = await getGoals(household.id, user.id, today, { includeArchived: true });
  const active = all.filter((g) => !g.archived);
  const archived = all.filter((g) => g.archived);
  const base = household.baseCurrency;
  const saved = sumAmounts(active.filter((g) => g.currency === base).map((g) => g.saved));
  const writer = canWrite(user);

  return (
    <>
      <PageHeader
        eyebrow={active.length ? `${active.length} goal${active.length === 1 ? "" : "s"} · ${formatMoney(saved, base)} saved` : "Plan"}
        title="Savings goals"
        action={
          writer ? (
            <Link href="/goals/new" className="btn-primary">
              <Plus size={16} aria-hidden="true" /> Goal
            </Link>
          ) : null
        }
      />
      <PlanTabs active="/goals" />
      {active.length ? (
        <div className="flex flex-col gap-3">
          {active.map((g) => (
            <GoalCard key={g.id} g={g} today={today} href={`/goals/${g.id}`} />
          ))}
          <p className="px-1 text-sm text-muted">
            Adding money to a goal records a transfer into its account. It isn&apos;t counted as spending.
          </p>
        </div>
      ) : (
        <div className="card flex flex-col gap-3 p-5">
          <p className="font-semibold">No savings goals yet.</p>
          <p className="text-sm text-muted">
            Save towards an emergency fund, a holiday or a renovation. BudgetBudie shows your progress and how much you need to
            put aside each month to get there on time.
          </p>
          {writer ? (
            <Link href="/goals/new" className="btn-primary self-start">
              Add your first goal
            </Link>
          ) : null}
        </div>
      )}
      {archived.length ? (
        <section className="mt-8">
          <h2 className="mb-2 px-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">Archived</h2>
          <div className="flex flex-col gap-3 opacity-80">
            {archived.map((g) => (
              <GoalCard key={g.id} g={g} today={today} href={`/goals/${g.id}`} />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
