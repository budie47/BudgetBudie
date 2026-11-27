import { Plane, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { PlanTabs } from "@/components/plan-tabs";
import { VisibilityPill } from "@/components/visibility-pill";
import { canWrite, requireUser } from "@/lib/auth";
import { formatDateRange, todayIn } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getTrips } from "@/lib/trips";

export const metadata: Metadata = { title: "Trips" };

export default async function TripsPage() {
  const { user, household } = await requireUser();
  const today = todayIn(household.timezone);
  const trips = await getTrips(household.id, user.id);
  const base = household.baseCurrency;
  const writer = canWrite(user);

  return (
    <>
      <PageHeader
        eyebrow="Plan"
        title="Trips"
        action={
          writer ? (
            <Link href="/trips/new" className="btn-primary">
              <Plus size={16} aria-hidden="true" /> Trip
            </Link>
          ) : null
        }
      />
      <PlanTabs active="/trips" />
      {trips.length ? (
        <ul className="flex flex-col gap-3">
          {trips.map((t) => {
            const now = t.startDate <= today && today <= t.endDate;
            return (
              <li key={t.id}>
                <Link href={`/trips/${t.id}`} className="card flex flex-col gap-2 p-4 transition hover:bg-surface-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <Plane size={16} className="shrink-0 text-muted" aria-hidden="true" />
                      <span className="truncate font-semibold">{t.name}</span>
                    </span>
                    {now ? (
                      <span className="rounded-full bg-info-soft px-2 py-0.5 text-xs font-bold text-info">On now</span>
                    ) : t.startDate > today ? (
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-bold text-muted">Coming up</span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="tabular">
                      <b className="font-display text-xl">{formatMoney(t.spent, base)}</b>{" "}
                      <span className="text-sm text-muted">{t.budget ? `of ${formatMoney(t.budget, base)}` : "spent"}</span>
                    </span>
                    <span className="text-sm text-muted">{t.currency}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted">
                    <span>
                      {formatDateRange(t.startDate, t.endDate)} · {t.entries} {t.entries === 1 ? "entry" : "entries"}
                    </span>
                    <VisibilityPill visibility={t.visibility} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card flex flex-col gap-3 p-5">
          <p className="font-semibold">No trips yet.</p>
          <p className="text-sm text-muted">
            Add a trip before you travel. While it&apos;s on, new expenses start in the local currency, show what they are in
            ringgit, and add up into one trip total.
          </p>
          {writer ? (
            <Link href="/trips/new" className="btn-primary self-start">
              Plan a trip
            </Link>
          ) : null}
        </div>
      )}
    </>
  );
}
