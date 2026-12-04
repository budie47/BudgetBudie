"use server";

import { randomBytes } from "node:crypto";
import { and, eq, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { revokeAllApiTokens } from "@/lib/api-tokens";
import { invites, sessions, users } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { hashPassword, requireOwner } from "@/lib/auth";
import { INVITE_HOURS, appOrigin, newInviteToken } from "@/lib/invites";
import { isUuid } from "@/lib/queries";

const ROLES = ["member", "viewer"] as const;

export async function createInvite(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireOwner();
  const role = String(formData.get("role") ?? "member");
  if (!ROLES.includes(role as (typeof ROLES)[number])) return { error: "Choose a role." };
  const name = String(formData.get("name") ?? "").trim().slice(0, 80) || null;
  const { token, tokenHash } = newInviteToken();
  await db.insert(invites).values({
    householdId: household.id,
    tokenHash,
    role: role as (typeof ROLES)[number],
    name,
    createdBy: user.id,
    expiresAt: new Date(Date.now() + INVITE_HOURS * 60 * 60 * 1000),
  });
  revalidatePath("/settings/family");
  return {
    ok: `Invite link ready${name ? ` for ${name}` : ""}. It works once and expires in ${INVITE_HOURS} hours.`,
    data: { link: `${await appOrigin()}/join/${token}` },
  };
}

export async function revokeInvite(formData: FormData) {
  const { household } = await requireOwner();
  const id = String(formData.get("id") ?? "");
  if (isUuid(id)) {
    await db.delete(invites).where(and(eq(invites.id, id), eq(invites.householdId, household.id), isNull(invites.usedAt)));
  }
  revalidatePath("/settings/family");
}

/** Finds another member of the owner's household. The owner can't change themselves here. */
async function findOtherMember(householdId: string, ownerId: string, id: string) {
  if (!isUuid(id)) return null;
  const [member] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), eq(users.householdId, householdId), ne(users.id, ownerId)))
    .limit(1);
  return member ?? null;
}

export async function changeRole(formData: FormData) {
  const { user, household } = await requireOwner();
  const member = await findOtherMember(household.id, user.id, String(formData.get("id") ?? ""));
  const role = String(formData.get("role") ?? "");
  if (member && member.role !== "owner" && ROLES.includes(role as (typeof ROLES)[number])) {
    await db.update(users).set({ role: role as (typeof ROLES)[number] }).where(eq(users.id, member.id));
  }
  revalidatePath("/settings/family");
}

export async function resetMemberPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireOwner();
  const member = await findOtherMember(household.id, user.id, String(formData.get("id") ?? ""));
  if (!member) return { error: "That member no longer exists." };
  const temporary = randomBytes(9).toString("base64url");
  await db.update(users).set({ passwordHash: await hashPassword(temporary) }).where(eq(users.id, member.id));
  await db.delete(sessions).where(eq(sessions.userId, member.id));
  await revokeAllApiTokens(member.id);
  return {
    ok: `Temporary password for ${member.name}. Give it to them in person; they should change it in Settings after signing in.`,
    data: { password: temporary },
  };
}

export async function setMemberDisabled(formData: FormData) {
  const { user, household } = await requireOwner();
  const member = await findOtherMember(household.id, user.id, String(formData.get("id") ?? ""));
  if (member && member.role !== "owner") {
    const disabled = formData.get("disabled") === "1";
    await db.update(users).set({ disabled }).where(eq(users.id, member.id));
    if (disabled) {
      await db.delete(sessions).where(eq(sessions.userId, member.id));
      await revokeAllApiTokens(member.id);
    }
  }
  revalidatePath("/settings/family");
}
