"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHash } from "node:crypto";
import { db } from "@/db";
import { revokeAllApiTokens } from "@/lib/api-tokens";
import { categories, households, sessions, users } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { SESSION_COOKIE, hashPassword, requireUser, verifyPassword } from "@/lib/auth";
import { CATEGORY_COLORS } from "@/lib/defaults";
import { isUuid } from "@/lib/queries";

export async function updateHousehold(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  if (user.role !== "owner") return { error: "Only the household owner can change this." };
  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 80) return { error: "Enter a household name under 80 characters." };
  const paydayText = String(formData.get("payday") ?? "");
  const payday = paydayText ? Number(paydayText) : null;
  if (payday !== null && !(Number.isInteger(payday) && payday >= 1 && payday <= 31)) return { error: "Choose a payday from the list." };
  const emergencyMonths = Number(formData.get("emergencyMonths") ?? household.emergencyMonths);
  if (!Number.isInteger(emergencyMonths) || emergencyMonths < 1 || emergencyMonths > 12) return { error: "Choose an emergency fund size from the list." };
  await db.update(households).set({ name, payday, emergencyMonths }).where(eq(households.id, household.id));
  revalidatePath("/", "layout");
  return { ok: "Household settings saved." };
}

export async function updateProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user } = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 80) return { error: "Enter your name, under 80 characters." };
  await db.update(users).set({ name }).where(eq(users.id, user.id));
  revalidatePath("/", "layout");
  return { ok: "Name saved." };
}

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user } = await requireUser();
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!(await verifyPassword(user.passwordHash, current))) {
    return { error: "Your current password isn't right.", fieldErrors: { current: "Doesn't match." } };
  }
  if (next.length < 10) return { error: "Use at least 10 characters.", fieldErrors: { next: "At least 10 characters." } };
  if (next !== confirm) return { error: "The new passwords don't match.", fieldErrors: { confirm: "Doesn't match." } };
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, user.id));
  // Sign out other devices; keep this one signed in.
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  const thisSession = createHash("sha256").update(token).digest("hex");
  await db.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.id, thisSession)));
  await revokeAllApiTokens(user.id);
  return { ok: "Password changed. Other devices have been signed out and Claude access tokens revoked." };
}

function parseColor(value: FormDataEntryValue | null) {
  const color = String(value ?? "");
  return CATEGORY_COLORS.includes(color) || /^#[0-9a-fA-F]{6}$/.test(color) ? color : CATEGORY_COLORS[0];
}

export async function createCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  if (user.role === "viewer") return { error: "Viewers can't change categories." };
  const name = String(formData.get("name") ?? "").trim();
  const kind = formData.get("kind") === "income" ? "income" : "expense";
  if (!name || name.length > 40) return { error: "Enter a category name under 40 characters.", values: { name } };
  await db.insert(categories).values({
    householdId: household.id,
    name,
    kind,
    color: parseColor(formData.get("color")),
    essential: kind === "expense" && formData.get("essential") === "on",
    sortOrder: 1000,
  });
  revalidatePath("/", "layout");
  return { ok: `Added "${name}".` };
}

export async function updateCategory(formData: FormData) {
  const { user, household } = await requireUser();
  if (user.role === "viewer") return;
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!isUuid(id) || !name || name.length > 40) return;
  await db
    .update(categories)
    .set({ name, color: parseColor(formData.get("color")), essential: formData.get("essential") === "on" })
    .where(and(eq(categories.id, id), eq(categories.householdId, household.id)));
  revalidatePath("/", "layout");
}

export async function setCategoryArchived(formData: FormData) {
  const { user, household } = await requireUser();
  if (user.role === "viewer") return;
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return;
  await db
    .update(categories)
    .set({ archived: formData.get("archived") === "1" })
    .where(and(eq(categories.id, id), eq(categories.householdId, household.id)));
  revalidatePath("/", "layout");
}

/** Shows or hides savings and asset balances for the signed-in person. */
export async function setHideSavings(formData: FormData) {
  const { user } = await requireUser();
  await db.update(users).set({ hideSavings: formData.get("hide") === "1" }).where(eq(users.id, user.id));
  revalidatePath("/", "layout");
  const back = String(formData.get("back") ?? "");
  redirect(["/", "/accounts", "/reports"].includes(back) ? back : "/accounts");
}
