import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { canWrite, requireUser } from "@/lib/auth";
import { addDays, todayIn } from "@/lib/dates";
import { CURRENCIES } from "@/lib/defaults";
import { getMembers } from "@/lib/queries";
import { TripForm } from "../trip-form";
import { createTrip } from "../actions";

export const metadata: Metadata = { title: "Add trip" };

export default async function NewTripPage() {
  const { user, household } = await requireUser();
  if (!canWrite(user)) redirect("/trips");
  const members = await getMembers(household.id);
  const today = todayIn(household.timezone);
  const base = household.baseCurrency;
  return (
    <>
      <PageHeader eyebrow="Trips" title="Plan a trip" />
      <TripForm
        action={createTrip}
        currencies={CURRENCIES.filter((c) => c !== base).concat(base)}
        baseCurrency={base}
        hasFamily={members.length > 1}
        initial={{ name: "", startDate: today, endDate: addDays(today, 4), currency: base === "MYR" ? "THB" : "MYR", budget: "", shared: false }}
      />
    </>
  );
}
