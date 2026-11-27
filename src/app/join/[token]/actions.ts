"use server";

import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { invites, users } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { createSession, hashPassword } from "@/lib/auth";
import { echoValues } from "@/lib/form-values";
import { findUsableInvite } from "@/lib/invites";

const JoinSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: z.email("Enter a valid email address.").trim().toLowerCase(),
  password: z.string().min(10, "Use at least 10 characters.").max(200),
  confirm: z.string(),
});

export async function acceptInvite(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const values = echoValues(formData, ["password", "confirm", "token"]);
  const invite = await findUsableInvite(token);
  if (!invite) return { error: "This invite link has expired or was already used. Ask for a new one." };

  const parsed = JoinSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { error: "Check the highlighted fields.", fieldErrors, values };
  }
  const data = parsed.data;
  if (data.password !== data.confirm) {
    return { error: "Check the highlighted fields.", fieldErrors: { confirm: "The passwords don't match." }, values };
  }
  const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, data.email)).limit(1);
  if (taken) {
    return { error: "That email is already used here. Sign in instead, or use another email.", fieldErrors: { email: "Already in use." }, values };
  }

  const passwordHash = await hashPassword(data.password);
  const userId = await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ householdId: invite.householdId, name: data.name, email: data.email, passwordHash, role: invite.role })
      .returning({ id: users.id });
    // Mark the invite used only if nobody else used it in the meantime.
    const used = await tx
      .update(invites)
      .set({ usedAt: new Date(), usedBy: user.id })
      .where(and(eq(invites.id, invite.id), isNull(invites.usedAt)))
      .returning({ id: invites.id });
    if (!used.length) tx.rollback();
    return user.id;
  });

  await createSession(userId);
  redirect("/?joined=1");
}
