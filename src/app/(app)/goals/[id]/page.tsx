import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/form-bits";
import { GoalBar, goalSummary } from "@/components/goal-card";
import { PageHeader } from "@/components/page-header";
import { GroupedTransactions } from "@/components/transaction-list";
import { VisibilityPill } from "@/components/visibility-pill";
import { canWrite, requireUser } from "@/lib/auth";
import { formatDate, todayIn } from "@/lib/dates";
import { isDebtType } from "@/lib/defaults";
import { getGoals } from "@/lib/goals";
import { formatMoney } from "@/lib/money";
import { getAccountsWithBalances, getActivity, getMembers, isUuid } from "@/lib/queries";
import { GoalForm } from "../goal-form";
import { setGoalArchived, updateGoal } from "../actions";

export const metadata: Metadata = { title: "Savings goal" };

export default async function GoalPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { user, household } = await requireUser();
  const { id } = await params;
  const { saved } = await searchParams;
  if (!isUuid(id)) notFound();
  const today = todayIn(household.timezone);
  const [g] = await getGoals(household.id, user.id, today, { includeArchived: true, ids: [id] });
  if (!g) notFound();
  const isOwner = g.ownerId === user.id;
  const [activity, accountRows, members] = await Promise.all([
    getActivity(household.id, user.id, { goalId: g.id }, 30),
    isOwner ? getAccountsWithBalances(household.id, user.id, true) : Promise.resolve([]),
    getMembers(household.id),
  ]);
  const ret = encodeURIComponent(`/goals/${g.id}`);
  const p = g.projection;

  return (
    <>
      <PageHeader eyebrow="Savings goal" title={g.name} />
      {saved ? (
        <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
          Saved.
        </p>
      ) : null}

      <section className="card mb-5 flex flex-col gap-3 p-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="tabular">
            <b className="font-display text-3xl font-extrabold">{formatMoney(g.saved, g.currency)}</b>{" "}
            <span className="text-muted">of {formatMoney(g.targetAmount, g.currency)}</span>
          </p>
          <span className="tabular text-sm font-semibold text-muted">{Math.floor(g.percent)}%</span>
        </div>
        <GoalBar g={g} />
        <p className="text-sm">{goalSummary(g, today)}</p>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
          <div className="rounded-xl bg-surface-2 px-3 py-2.5">
            <dt className="text-[11px] font-semibold tracking-wider text-muted uppercase">Still to save</dt>
            <dd className="tabular font-bold">{formatMoney(p.remaining.toFixed(2), g.currency)}</dd>
          </div>
          <div className="rounded-xl bg-surface-2 px-3 py-2.5">
            <dt className="text-[11px] font-semibold tracking-wider text-muted uppercase">Recent pace</dt>
            <dd className="tabular font-bold">{formatMoney(g.pace.toFixed(2), g.currency)} / month</dd>
          </div>
          <div className="rounded-xl bg-surface-2 px-3 py-2.5">
            <dt className="text-[11px] font-semibold tracking-wider text-muted uppercase">Target date</dt>
            <dd className="font-bold">{g.targetDate ? formatDate(g.targetDate) : "None"}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <VisibilityPill visibility={g.visibility} />
          <span>Kept in {g.accountName}</span>
          {!isOwner ? <span>· {g.ownerName}&apos;s goal</span> : null}
        </div>
        {canWrite(user) && !g.archived ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/add?type=transfer&goal=${g.id}&return=${ret}`} className="btn-primary">
              <ArrowDownLeft size={16} aria-hidden="true" /> Add money
            </Link>
            <Link href={`/add?type=transfer&goal=${g.id}&account=${g.accountId}&return=${ret}`} className="btn-ghost">
              <ArrowUpRight size={16} aria-hidden="true" /> Take money out
            </Link>
          </div>
        ) : null}
      </section>

      <section className="mb-8">
        <h2 className="mb-2 px-2 text-lg font-bold">Money in and out</h2>
        {activity.rows.length ? (
          <GroupedTransactions rows={activity.rows} today={today} showPayer={members.length > 1} baseCurrency={household.baseCurrency} />
        ) : (
          <p className="card p-5 text-sm text-muted">
            Nothing yet{g.startingAmount !== "0.00" ? ` besides the ${formatMoney(g.startingAmount, g.currency)} you started with` : ""}. Use{" "}
            <b className="text-ink">Add money</b> when you move money into {g.accountName}.
          </p>
        )}
      </section>

      {isOwner ? (
        <>
          <h2 className="mb-3 px-1 text-lg font-bold">Edit goal</h2>
          <GoalForm
            action={updateGoal}
            accounts={accountRows
              .filter((a) => !isDebtType(a.type) && (!a.archived || a.id === g.accountId))
              .map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
            hasFamily={members.length > 1}
            initial={{
              id: g.id,
              name: g.name,
              targetAmount: g.targetAmount,
              startingAmount: g.startingAmount === "0.00" ? "" : g.startingAmount,
              targetDate: g.targetDate ?? "",
              accountId: g.accountId,
              color: g.color,
              shared: g.visibility === "household",
              emergencyFund: g.isEmergencyFund,
            }}
          />
          <form action={setGoalArchived} className="mt-8 flex flex-col gap-3 border-t border-line pt-6">
            <input type="hidden" name="id" value={g.id} />
            <input type="hidden" name="archived" value={g.archived ? "0" : "1"} />
            <p className="text-sm text-muted">
              {g.archived
                ? "This goal is archived. Restore it to save towards it again."
                : "Archive a goal you've reached or given up on. Its transfers stay in your history."}
            </p>
            <SubmitButton className={g.archived ? "btn-ghost self-start" : "btn-danger self-start"}>
              {g.archived ? "Restore goal" : "Archive goal"}
            </SubmitButton>
          </form>
        </>
      ) : (
        <p className="text-sm text-muted">Only {g.ownerName} can change or archive this goal.</p>
      )}
    </>
  );
}
