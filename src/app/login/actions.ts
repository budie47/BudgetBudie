"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  clearLoginFailures,
  createSession,
  destroySession,
  getDummyHash,
  loginBlockedFor,
  recordLoginFailure,
  verifyPassword,
} from "@/lib/auth";
import type { FormState } from "@/components/form-bits";

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  const values = { email };
  if (!email || !password) return { error: "Enter your email and password.", values };

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() ?? h.get("x-real-ip") ?? "local";
  const key = `${ip}|${email}`;
  const blockedMinutes = loginBlockedFor(key);
  if (blockedMinutes) {
    return {
      error: `Too many failed attempts. Try again in ${blockedMinutes} minute${blockedMinutes === 1 ? "" : "s"}.`,
      values,
    };
  }

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  // Check a dummy hash for unknown emails so both cases take the same time.
  const ok = user
    ? await verifyPassword(user.passwordHash, password)
    : (await verifyPassword(await getDummyHash(), password), false);
  if (!user || !ok || user.disabled) {
    recordLoginFailure(key);
    return { error: "That email and password don't match.", values };
  }

  clearLoginFailures(key);
  await createSession(user.id);
  const next = String(formData.get("next") ?? "");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
