"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { trips } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { requireUser } from "@/lib/auth";
import { isValidDate } from "@/lib/dates";
import { CURRENCIES } from "@/lib/defaults";
import { echoValues } from "@/lib/form-values";
import { parseAmount } from "@/lib/money";
import { isUuid } from "@/lib/queries";

function parseTripForm(formData: FormData) {
  const fieldErrors: Record<string, string> = {};
  const name = String(formData.get("name") ?? "").trim();
  if (!name) fieldErrors.name = "Give the trip a name.";
  else if (name.length > 60) fieldErrors.name = "Keep it under 60 characters.";
  const startDate = String(formData.get("startDate") ?? "");
  const endDate = String(formData.get("endDate") ?? "");
  if (!isValidDate(startDate)) fieldErrors.startDate = "Choose the first day.";
  if (!isValidDate(endDate)) fieldErrors.endDate = "Choose the last day.";
  else if (isValidDate(startDate) && endDate < startDate) fieldErrors.endDate = "The trip can't end before it starts.";
  const currency = String(formData.get("currency") ?? "");
  if (!CURRENCIES.includes(currency)) fieldErrors.currency = "Choose a currency.";
  const rawBudget = String(formData.get("budget") ?? "").trim();
  const budget = rawBudget ? parseAmount(rawBudget) : null;
  if (budget && !budget.ok) fieldErrors.budget = budget.error;
  return {
    fieldErrors,
    values: {
      name,
      startDate,
      endDate,
      currency,
      budget: budget?.ok ? budget.value : null,
      visibility: (formData.get("share") === "on" ? "household" : "private") as "household" | "private",
    },
  };
}

export async function createTrip(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  if (user.role === "viewer") return { error: "Viewers can't add trips." };
  const { fieldErrors, values } = parseTripForm(formData);
  if (Object.keys(fieldErrors).length) return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
  const [trip] = await db.insert(trips).values({ ...values, householdId: household.id, ownerId: user.id }).returning({ id: trips.id });
  revalidatePath("/", "layout");
  redirect(`/trips/${trip.id}`);
}

export async function updateTrip(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  const id = String(formData.get("id") ?? "");
  const { fieldErrors, values } = parseTripForm(formData);
  if (Object.keys(fieldErrors).length) return { error: "Check the highlighted fields.", fieldErrors, values: echoValues(formData) };
  const updated = isUuid(id)
    ? await db
        .update(trips)
        .set(values)
        .where(and(eq(trips.id, id), eq(trips.householdId, household.id), eq(trips.ownerId, user.id)))
        .returning({ id: trips.id })
    : [];
  if (!updated.length) return { error: "Only the person who created this trip can change it." };
  revalidatePath("/", "layout");
  redirect(`/trips/${id}?saved=1`);
}

/** Deleting a trip keeps its entries; they're just no longer grouped. */
export async function deleteTrip(formData: FormData) {
  const { user, household } = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (isUuid(id)) {
    await db.delete(trips).where(and(eq(trips.id, id), eq(trips.householdId, household.id), eq(trips.ownerId, user.id)));
  }
  revalidatePath("/", "layout");
  redirect("/trips");
}
