import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DebtCard } from "@/components/debt-card";
import { PageHeader } from "@/components/page-header";
import { PlanTabs } from "@/components/plan-tabs";
import { canWrite, requireUser } from "@/lib/auth";
import { todayIn } from "@/lib/dates";
import { getDebts } from "@/lib/debts";
import { getGoals } from "@/lib/goals";
import { formatMoney, sumAmounts } from "@/lib/money";

export const metadata: Metadata = { title: "Debts" };

export default async function DebtsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { user, household } = await requireUser();
  const { saved } = await searchParams;
  const today = todayIn(household.timezone);
  const [debts, pots] = await Promise.all([getDebts(household.id, user.id, today), getGoals(household.id, user.id, today)]);
  const potFor = (id: string) => pots.find((p) => p.card?.id === id && p.ownerId === user.id) ?? pots.find((p) => p.card?.id === id);
  const base = household.baseCurrency;
  const inBase = debts.filter((d) => d.currency === base);
  const owed = sumAmounts(inBase.map((d) => d.owed));
  const paid = sumAmounts(inBase.map((d) => d.paidThisMonth));
  const writer = canWrite(user);
  const due = debts.filter((d) => d.months.at(-1)!.status && Number(d.owed) > 0);
  const paidCount = due.filter((d) => d.months.at(-1)!.status === "paid").length;
  const loans = debts.filter((d) => d.type === "loan");
  const cards = debts.filter((d) => d.type === "credit_card");
  // Interest decides which card to clear first in the priority list.
  const noRate = debts.filter((d) => Number(d.owed) > 0 && d.interestRate === null);

  return (
    <>
      <PageHeader
        eyebrow={`${formatMoney(paid, base)} paid this month`}
        title="Debts"
        action={
          writer ? (
            <Link href="/accounts/new?type=loan&return=%2Fdebts" className="btn-primary">
              <Plus size={16} aria-hidden="true" /> Debt
            </Link>
          ) : null
        }
      />
      <PlanTabs active="/debts" />
      {saved ? (
        <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
          Payment saved.
        </p>
      ) : null}
      {debts.length ? (
        <>
          <div className="card mb-5 p-5">
            <p className="text-sm text-muted">Total owed</p>
            <p className="tabular font-display text-3xl font-extrabold">{formatMoney(owed, base)}</p>
            {due.length ? (
              <p className={`mt-1 text-sm font-semibold ${paidCount === due.length ? "text-accent" : "text-bad"}`}>
                {paidCount === due.length
                  ? `All ${due.length === 1 ? "" : `${due.length} `}paid this month`
                  : paidCount === 0
                    ? due.length === 1
                      ? "Not paid this month"
                      : `None of ${due.length} paid this month`
                    : `${paidCount} of ${due.length} paid this month`}
              </p>
            ) : null}
            <p className="mt-1 text-sm text-muted">
              Balances go down as you record payments. A month counts as paid once its payments reach the monthly instalment or minimum payment.
            </p>
          </div>
          {noRate.length ? (
            <div className="mb-5 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
              <p className="font-semibold">Add the interest rate for {noRate.map((d) => d.name).join(", ")}</p>
              <p>
                It decides which debt to clear first in your priorities. Use 0 if the balance already includes the
                interest, as with most car loans.
              </p>
              {writer ? (
                <ul className="mt-1 flex flex-wrap gap-x-4">
                  {noRate.map((d) => (
                    <li key={d.id}>
                      <Link href={`/accounts/${d.id}`} className="font-semibold underline">
                        Edit {d.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          {[
            ["Loans", loans],
            ["Credit cards", cards],
          ].map(([label, list]) =>
            (list as typeof debts).length ? (
              <section key={label as string} className="mb-6">
                <h2 className="mb-2 px-1 font-sans text-xs font-bold tracking-wider text-muted uppercase">{label as string}</h2>
                <div className="flex flex-col gap-3">
                  {(list as typeof debts).map((d) => (
                    <DebtCard key={d.id} d={d} canPay={writer} pot={potFor(d.id)} />
                  ))}
                </div>
              </section>
            ) : null,
          )}
        </>
      ) : (
        <div className="card flex flex-col gap-3 p-5">
          <p className="font-semibold">No debts tracked.</p>
          <p className="text-sm text-muted">
            Add a car loan, housing loan, PTPTN or personal loan to see what&apos;s left, when payments are due and when
            you&apos;ll be debt-free. Credit cards you add under Accounts show up here too.
          </p>
          {writer ? (
            <Link href="/accounts/new?type=loan&return=%2Fdebts" className="btn-primary self-start">
              Add a debt
            </Link>
          ) : null}
        </div>
      )}
    </>
  );
}
