import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CreditCard } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/form-bits";
import { GoalBar, goalSummary } from "@/components/goal-card";
import { PageHeader } from "@/components/page-header";
import { GroupedTransactions } from "@/components/transaction-list";
import { VisibilityPill } from "@/components/visibility-pill";
import { canWrite, requireUser } from "@/lib/auth";
import { formatDate, formatDayMonth, todayIn } from "@/lib/dates";
import { isDebtType } from "@/lib/defaults";
import { getGoals } from "@/lib/goals";
import { formatMoney } from "@/lib/money";
import { getCardsWithoutPot, getPotMoves, getUncoveredEntries } from "@/lib/pots";
import { getAccountsWithBalances, getActivity, getMembers, isUuid } from "@/lib/queries";
import { GoalForm } from "../goal-form";
import { deletePotMove, setGoalArchived, updateGoal } from "../actions";

export const metadata: Metadata = { title: "Pot" };

export default async function GoalPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { user, household } = await requireUser();
  const { id } = await params;
  const { saved } = await searchParams;
  if (!isUuid(id)) notFound();
  const today = todayIn(household.timezone);
  const [g] = await getGoals(household.id, user.id, today, { includeArchived: true, ids: [id] });
  if (!g) notFound();
  const isOwner = g.ownerId === user.id;
  const [activity, accountRows, members, moves, cards, uncovered] = await Promise.all([
    getActivity(household.id, user.id, { goalId: g.id }, 30),
    isOwner ? getAccountsWithBalances(household.id, user.id, true) : Promise.resolve([]),
    getMembers(household.id),
    getPotMoves(household.id, user.id, g.id, 30),
    isOwner ? getCardsWithoutPot(household.id, user.id, g.id) : Promise.resolve([]),
    getUncoveredEntries(household.id, user.id, g),
  ]);
  const cover = g.card?.cover;
  const canMove = canWrite(user) && !g.archived && g.accountVisible;
  const ret = encodeURIComponent(`/goals/${g.id}`);
  const p = g.projection;

  return (
    <>
      <PageHeader eyebrow={g.card ? "Card payment pot" : "Pot"} title={g.name} />
      {saved ? (
        <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
          Saved.
        </p>
      ) : null}

      <section className="card mb-5 flex flex-col gap-3 p-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="tabular">
            <b className="font-display text-3xl font-extrabold">{formatMoney(g.saved, g.currency)}</b>{" "}
            {g.targetAmount ? <span className="text-muted">of {formatMoney(g.targetAmount, g.currency)}</span> : null}
            {g.card ? <span className="text-muted">put aside</span> : null}
          </p>
          {g.percent !== null ? <span className="tabular text-sm font-semibold text-muted">{Math.floor(g.percent)}%</span> : null}
        </div>
        <GoalBar g={g} />
        {g.projection.status !== "no_target" || g.card ? <p className="text-sm">{goalSummary(g, today)}</p> : null}
        {cover ? (
          <dl className="grid grid-cols-3 gap-2 text-sm">
            {(
              [
                ["Owed", cover.owed, ""],
                ["Put aside", cover.aside, "text-accent"],
                cover.extra !== "0.00" ? ["Extra", cover.extra, ""] : ["Not covered", cover.short, cover.short === "0.00" ? "" : "text-warn"],
              ] as const
            ).map(([label, value, tone]) => (
              <div key={label} className="rounded-xl bg-surface-2 px-3 py-2.5">
                <dt className="text-[11px] font-semibold tracking-wider text-muted uppercase">{label}</dt>
                <dd className={`tabular font-bold ${tone}`}>{formatMoney(value, g.currency)}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {g.targetAmount ? (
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
        ) : null}
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <VisibilityPill visibility={g.visibility} />
          <span>Kept in {g.accountName}</span>
          {!isOwner ? <span>· {g.ownerName}&apos;s pot</span> : null}
        </div>
        {canMove ? (
          <div className="flex flex-wrap gap-2">
            {g.card && cover && Number(cover.payable) > 0 ? (
              <Link
                href={`/add?type=transfer&goal=${g.id}&account=${g.accountId}&to=${g.card.id}&amount=${cover.payable}&return=${ret}`}
                className="btn-primary"
              >
                <CreditCard size={16} aria-hidden="true" /> Pay card
              </Link>
            ) : null}
            <Link href={`/goals/move?${g.card ? "to" : "from"}=${g.id}`} className="btn-ghost">
              <ArrowLeftRight size={16} aria-hidden="true" /> {g.card ? "Move from a pot" : "Move to another pot"}
            </Link>
            <Link href={`/add?type=transfer&goal=${g.id}&return=${ret}`} className={g.card ? "btn-ghost" : "btn-primary"}>
              <ArrowDownLeft size={16} aria-hidden="true" /> Add money
            </Link>
            <Link href={`/add?type=transfer&goal=${g.id}&account=${g.accountId}&return=${ret}`} className="btn-ghost">
              <ArrowUpRight size={16} aria-hidden="true" /> Take money out
            </Link>
          </div>
        ) : null}
      </section>

      {uncovered.length && canMove ? (
        <section className="mb-8">
          <h2 className="px-2 text-lg font-bold">Not set aside yet</h2>
          <p className="mb-2 px-2 text-sm text-muted">Spent on {g.card!.name} with nothing moved into this pot. Open one to choose where the money comes from.</p>
          <ul className="card divide-y divide-line">
            {uncovered.map((e) => (
              <li key={e.id}>
                <Link href={`/transactions/${e.id}`} className="flex items-baseline justify-between gap-3 px-4 py-3 hover:bg-surface-2">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{e.merchant || e.note || (e.type === "transfer" ? "Transfer" : "Card entry")}</span>
                    <span className="block text-sm text-muted">{formatDate(e.occurredOn)}</span>
                  </span>
                  <span className="tabular shrink-0 font-semibold">{formatMoney(e.amount, e.currency)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {moves.length ? (
        <section className="mb-8">
          <h2 className="mb-2 px-2 text-lg font-bold">Moved between pots</h2>
          <ul className="card divide-y divide-line">
            {moves.map((m) => {
              const incoming = !m.amount.startsWith("-");
              const other = m.other ?? `${g.accountName}, not in a pot`;
              return (
                <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      {incoming ? "From" : "To"} {other}
                    </span>
                    <span className="block truncate text-sm text-muted">
                      {formatDayMonth(m.occurredOn)}
                      {m.entryLabel ? (
                        <>
                          {" · for "}
                          {m.entryId ? (
                            <Link href={`/transactions/${m.entryId}`} className="font-semibold text-accent">
                              {m.entryLabel}
                            </Link>
                          ) : (
                            m.entryLabel
                          )}
                        </>
                      ) : null}
                      {m.note ? ` · ${m.note}` : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    <span className={`tabular font-semibold ${incoming ? "text-accent" : ""}`}>
                      {incoming ? "+" : "−"}
                      {formatMoney(m.amount.replace("-", ""), g.currency)}
                    </span>
                    {m.canDelete ? (
                      <form action={deletePotMove}>
                        <input type="hidden" name="id" value={m.id} />
                        <input type="hidden" name="back" value={g.id} />
                        <button type="submit" className="text-sm font-semibold text-muted hover:text-bad">
                          Undo
                        </button>
                      </form>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section className="mb-8">
        <h2 className="mb-2 px-2 text-lg font-bold">Money in and out</h2>
        {activity.rows.length ? (
          <GroupedTransactions rows={activity.rows} today={today} showPayer={members.length > 1} baseCurrency={household.baseCurrency} />
        ) : (
          <p className="card p-5 text-sm text-muted">
            Nothing yet{Number(g.startingAmount) !== 0 ? ` besides the ${formatMoney(g.startingAmount, g.currency)} you started with` : ""}. Use{" "}
            <b className="text-ink">Add money</b> when you move money into {g.accountName}.
          </p>
        )}
      </section>

      {isOwner ? (
        <>
          <h2 className="mb-3 px-1 text-lg font-bold">Edit pot</h2>
          <GoalForm
            action={updateGoal}
            accounts={accountRows
              .filter((a) => !isDebtType(a.type) && (!a.archived || a.id === g.accountId))
              .map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
            cards={cards}
            hasFamily={members.length > 1}
            initial={{
              id: g.id,
              name: g.name,
              targetAmount: g.targetAmount ?? "",
              startingAmount: g.startingAmount === "0.00" ? "" : g.startingAmount,
              targetDate: g.targetDate ?? "",
              accountId: g.accountId,
              color: g.color,
              shared: g.visibility === "household",
              emergencyFund: g.isEmergencyFund,
              cardAccountId: cards.some((c) => c.id === g.card?.id) ? g.card!.id : "",
              cardPayDay: String(g.card?.payDay ?? 1),
            }}
          />
          <form action={setGoalArchived} className="mt-8 flex flex-col gap-3 border-t border-line pt-6">
            <input type="hidden" name="id" value={g.id} />
            <input type="hidden" name="archived" value={g.archived ? "0" : "1"} />
            <p className="text-sm text-muted">
              {g.archived
                ? "This pot is archived. Restore it to use it again."
                : "Archive a pot you don't need any more. Anything left in it shows as money that isn't in a pot, and its history stays."}
            </p>
            <SubmitButton className={g.archived ? "btn-ghost self-start" : "btn-danger self-start"}>
              {g.archived ? "Restore pot" : "Archive pot"}
            </SubmitButton>
          </form>
        </>
      ) : (
        <p className="text-sm text-muted">Only {g.ownerName} can change or archive this pot.</p>
      )}
    </>
  );
}
