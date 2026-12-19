import { ArrowLeftRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { GoalCard } from "@/components/goal-card";
import { PageHeader } from "@/components/page-header";
import { PlanTabs } from "@/components/plan-tabs";
import { HiddenAmount, SavingsToggle } from "@/components/savings-toggle";
import { canWrite, requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/dates";
import { isSavingsType } from "@/lib/defaults";
import { getGoals } from "@/lib/goals";
import { compareAmounts, formatMoney, sumAmounts } from "@/lib/money";
import { getPotAccounts } from "@/lib/pots";

export const metadata: Metadata = { title: "Pots" };

export default async function GoalsPage({ searchParams }: { searchParams: Promise<{ moved?: string }> }) {
  const { user, household } = await requireUser();
  const { moved } = await searchParams;
  const today = todayIn(household.timezone);
  const all = await getGoals(household.id, user.id, today, { includeArchived: true });
  const active = all.filter((g) => !g.archived);
  const archived = all.filter((g) => g.archived);
  const accounts = await getPotAccounts(household.id, user.id, all);
  const base = household.baseCurrency;
  const total = sumAmounts(active.filter((g) => g.currency === base).map((g) => g.saved));
  const writer = canWrite(user);
  const elsewhere = active.filter((g) => !accounts.some((a) => a.id === g.accountId));

  return (
    <>
      <PageHeader
        eyebrow={active.length ? `${active.length} pot${active.length === 1 ? "" : "s"} · ${formatMoney(total, base)} in pots` : "Plan"}
        title="Pots"
        action={
          writer ? (
            <Link href="/goals/new" className="btn-primary">
              <Plus size={16} aria-hidden="true" /> Pot
            </Link>
          ) : null
        }
      />
      <PlanTabs active="/goals" />
      {moved ? (
        <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
          Money moved. Do the same at your bank if you haven&apos;t yet.
        </p>
      ) : null}
      {active.length ? (
        <div className="flex flex-col gap-8">
          {accounts.map((a) => {
            const pots = active.filter((g) => g.accountId === a.id);
            const hidden = user.hideSavings && isSavingsType(a.type);
            const sign = a.unassigned === null ? 0 : compareAmounts(a.unassigned, "0");
            return (
              <section key={a.id} aria-labelledby={`account-${a.id}`} className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3 px-1">
                  <h2 id={`account-${a.id}`} className="text-lg font-bold">
                    {a.name}
                  </h2>
                  {writer ? (
                    <Link href={`/goals/move?account=${a.id}`} className="btn-ghost px-3 py-1.5 text-sm">
                      <ArrowLeftRight size={16} aria-hidden="true" /> Move money
                    </Link>
                  ) : null}
                </div>
                {/* Pots that pay a card come first: that money is already spent. */}
                {[...pots.filter((g) => g.card), ...pots.filter((g) => !g.card)].map((g) => (
                  <GoalCard key={g.id} g={g} today={today} href={`/goals/${g.id}`} />
                ))}
                {a.unassigned === null ? null : hidden ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
                    <span>
                      Not in a pot: <HiddenAmount currency={a.currency === "MYR" ? "RM" : a.currency} />
                    </span>
                    <SavingsToggle hidden back="/goals" compact />
                  </div>
                ) : sign !== 0 ? (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm ${
                      sign > 0 ? "border border-dashed border-line" : "bg-warn-soft text-warn"
                    }`}
                  >
                    {sign > 0 ? (
                      <>
                        <span>
                          Not in a pot: <b className="tabular">{formatMoney(a.unassigned, a.currency)}</b>
                        </span>
                        {writer ? (
                          <Link href={`/goals/move?account=${a.id}&from=none&amount=${a.unassigned}`} className="font-semibold text-accent">
                            Put it in a pot ›
                          </Link>
                        ) : null}
                      </>
                    ) : (
                      <span>
                        These pots add up to <b className="tabular">{formatMoney(a.unassigned.replace("-", ""), a.currency)}</b> more than the
                        account holds. Check the account&apos;s balance or the pots.
                      </span>
                    )}
                  </div>
                ) : null}
              </section>
            );
          })}
          {elsewhere.length ? (
            <section className="flex flex-col gap-3">
              <h2 className="px-1 text-lg font-bold">Shared with you</h2>
              {elsewhere.map((g) => (
                <GoalCard key={g.id} g={g} today={today} href={`/goals/${g.id}`} />
              ))}
            </section>
          ) : null}
          <p className="px-1 text-sm text-muted">
            Putting money in a pot isn&apos;t counted as spending. BudgetBudie keeps the record; you move the real money in your banking app.
          </p>
        </div>
      ) : (
        <div className="card flex flex-col gap-3 p-5">
          <p className="font-semibold">No pots yet.</p>
          <p className="text-sm text-muted">
            A pot (tabung) is money you set aside inside an account: an emergency fund, trips, car repairs, or the money to pay your credit
            card. Give it a target and a date if you&apos;re saving up for something.
          </p>
          {writer ? (
            <Link href="/goals/new" className="btn-primary self-start">
              Add your first pot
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
