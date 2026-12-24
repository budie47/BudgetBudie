import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/form-bits";
import { PageHeader } from "@/components/page-header";
import { GroupedTransactions } from "@/components/transaction-list";
import { VisibilityPill } from "@/components/visibility-pill";
import { canWrite, requireUser } from "@/lib/auth";
import { formatDateRange, todayIn } from "@/lib/dates";
import { CURRENCIES } from "@/lib/defaults";
import { formatMoney, percentOf, subtractAmounts, sumAmounts } from "@/lib/money";
import { getActivity, getMembers, isUuid } from "@/lib/queries";
import { getTripBreakdown, getVisibleTrip } from "@/lib/trips";
import { TripForm } from "../trip-form";
import { deleteTrip, updateTrip } from "../actions";

export const metadata: Metadata = { title: "Trip" };

export default async function TripPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { user, household } = await requireUser();
  const { id } = await params;
  const { saved } = await searchParams;
  if (!isUuid(id)) notFound();
  const trip = await getVisibleTrip(household.id, user.id, id);
  if (!trip) notFound();
  const base = household.baseCurrency;
  const today = todayIn(household.timezone);
  const [breakdown, activity, members] = await Promise.all([
    getTripBreakdown(trip.id),
    getActivity(household.id, user.id, { tripId: trip.id }, 200),
    getMembers(household.id),
  ]);
  const spent = sumAmounts(breakdown.byCategory.map((c) => c.total));
  const pct = trip.budget ? percentOf(spent, trip.budget) : 0;
  const left = trip.budget ? subtractAmounts(trip.budget, spent) : null;
  const isOwner = trip.ownerId === user.id;

  return (
    <>
      <PageHeader eyebrow={formatDateRange(trip.startDate, trip.endDate)} title={trip.name} />
      {saved ? (
        <p role="status" className="mb-4 rounded-xl bg-accent-soft px-3.5 py-2.5 text-sm font-medium text-accent">
          Saved.
        </p>
      ) : null}
      <section className="card mb-5 flex flex-col gap-3 p-5">
        <p className="text-sm text-muted">Spent on this trip</p>
        <p className="tabular font-display text-3xl font-extrabold">{formatMoney(spent, base)}</p>
        {trip.budget ? (
          <>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2">
              <div
                className={`h-full rounded-full ${left!.startsWith("-") ? "bg-bad" : pct >= 80 ? "bg-warn-bar" : "bg-accent"}`}
                style={{ width: `${Math.min(100, Math.max(2, pct))}%` }}
              />
            </div>
            <p className="tabular text-sm text-muted">
              {left!.startsWith("-")
                ? `${formatMoney(left!.replace("-", ""), base)} over the ${formatMoney(trip.budget, base)} budget`
                : `${formatMoney(left!, base)} left of ${formatMoney(trip.budget, base)}`}
            </p>
          </>
        ) : null}
        {breakdown.byCurrency.some((c) => c.currency !== base) ? (
          <ul className="flex flex-wrap gap-2 text-sm">
            {breakdown.byCurrency.map((c) => (
              <li key={c.currency} className="tabular rounded-full bg-surface-2 px-3 py-1">
                {formatMoney(c.total, c.currency)}
                {c.currency !== base ? <span className="text-muted"> ≈ {formatMoney(c.base, base)}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <VisibilityPill visibility={trip.visibility} />
          <span>Local currency {trip.currency}</span>
        </div>
        {canWrite(user) ? (
          <Link href={`/add?trip=${trip.id}&return=${encodeURIComponent(`/trips/${trip.id}`)}`} className="btn-primary self-start">
            <Plus size={16} aria-hidden="true" /> Add trip expense
          </Link>
        ) : null}
      </section>

      {breakdown.byCategory.length ? (
        <section className="card mb-5 flex flex-col gap-2 p-5">
          <h2 className="font-sans text-base font-bold">By category</h2>
          <ul className="flex flex-col gap-2">
            {breakdown.byCategory.map((c) => (
              <li key={c.name} className="flex flex-col gap-1">
                <div className="flex justify-between gap-3 text-sm">
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="size-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                    {c.name}
                  </span>
                  <span className="tabular font-semibold">{formatMoney(c.total, base)}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(2, percentOf(c.total, spent))}%`, backgroundColor: c.color }} />
                </div>
              </li>
            ))}
          </ul>
          {trip.visibility === "household" && breakdown.byPerson.length > 1 ? (
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              {breakdown.byPerson.map((p) => (
                <span key={p.userId} className="tabular">
                  {p.name.split(" ")[0]} <b className="font-semibold text-ink">{formatMoney(p.total, base)}</b>
                </span>
              ))}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="mb-8">
        <h2 className="mb-2 px-2 text-lg font-bold">Entries</h2>
        {activity.rows.length ? (
          <GroupedTransactions rows={activity.rows} today={today} showPayer={members.length > 1} baseCurrency={base} />
        ) : (
          <p className="card p-5 text-sm text-muted">
            {spent !== "0.00"
              ? "The entries for this trip are private to the people who added them."
              : "Nothing tagged with this trip yet. Expenses you add while the trip is on are tagged automatically."}
          </p>
        )}
      </section>

      {isOwner ? (
        <>
          <h2 className="mb-3 px-1 text-lg font-bold">Edit trip</h2>
          <TripForm
            action={updateTrip}
            currencies={CURRENCIES}
            baseCurrency={base}
            hasFamily={members.length > 1}
            initial={{
              id: trip.id,
              name: trip.name,
              startDate: trip.startDate,
              endDate: trip.endDate,
              currency: trip.currency,
              budget: trip.budget ?? "",
              shared: trip.visibility === "household",
            }}
          />
          <form action={deleteTrip} className="mt-8 flex flex-col gap-3 border-t border-line pt-6">
            <input type="hidden" name="id" value={trip.id} />
            <p className="text-sm text-muted">Deleting the trip keeps all its entries. They just won&apos;t be grouped any more.</p>
            <SubmitButton className="btn-danger self-start">Delete trip</SubmitButton>
          </form>
        </>
      ) : null}
    </>
  );
}
