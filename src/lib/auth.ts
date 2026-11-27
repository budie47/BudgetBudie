import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { households, sessions, users, type Household, type User } from "@/db/schema";

export const SESSION_COOKIE = "bb_session";
// A session ends after 30 days without use, and in any case after 90 days.
const IDLE_DAYS = 30;
const MAX_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

// OWASP-recommended Argon2id settings.
const ARGON2_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

// Used to keep login timing the same whether or not the email exists.
let dummyHash: Promise<string> | undefined;
export function getDummyHash() {
  dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
  return dummyHash;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function isSecureRequest(): Promise<boolean> {
  const h = await headers();
  const proto = h.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  return (process.env.APP_URL ?? "").startsWith("https://");
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const h = await headers();
  await db.insert(sessions).values({
    id: hashToken(token),
    userId,
    expiresAt: new Date(Date.now() + IDLE_DAYS * DAY_MS),
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: await isSecureRequest(),
    path: "/",
    maxAge: MAX_DAYS * 24 * 60 * 60,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
  jar.delete(SESSION_COOKIE);
}

export type CurrentUser = { user: User; household: Household };

/** Returns the signed-in user, or null. Cached for the duration of a request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const id = hashToken(token);
  const rows = await db
    .select({ session: sessions, user: users, household: households })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(households, eq(households.id, users.householdId))
    .where(eq(sessions.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const now = Date.now();
  if (
    row.user.disabled ||
    row.session.expiresAt.getTime() <= now ||
    row.session.createdAt.getTime() + MAX_DAYS * DAY_MS <= now
  ) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }
  // Slide the idle window forward at most once an hour.
  if (row.session.expiresAt.getTime() - now < IDLE_DAYS * DAY_MS - 60 * 60 * 1000) {
    await db.update(sessions).set({ expiresAt: new Date(now + IDLE_DAYS * DAY_MS) }).where(eq(sessions.id, id));
    await db.update(users).set({ lastActiveAt: new Date(now) }).where(eq(users.id, row.user.id));
  }
  return { user: row.user, household: row.household };
});

/** For pages and actions that need a signed-in user. */
export async function requireUser(): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (current) return current;
  const anyHousehold = await db.select({ id: households.id }).from(households).limit(1);
  redirect(anyHousehold.length ? "/login" : "/setup");
}

/** Viewers can look but not change anything. */
export function canWrite(user: User): boolean {
  return user.role !== "viewer";
}

/** For actions that change data. Viewers get an error instead. */
export async function requireWriter(): Promise<CurrentUser> {
  const current = await requireUser();
  if (!canWrite(current.user)) throw new Error("Viewers can't make changes.");
  return current;
}

export async function requireOwner(): Promise<CurrentUser> {
  const current = await requireUser();
  if (current.user.role !== "owner") redirect("/settings");
  return current;
}

export async function isSetupComplete(): Promise<boolean> {
  const rows = await db.select({ id: households.id }).from(households).limit(1);
  return rows.length > 0;
}

// Simple in-memory limit on failed logins: 5 attempts per 15 minutes per
// email + address. BudgetBudie runs as a single container, so memory is enough.
const failures = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

export function loginBlockedFor(key: string): number {
  const entry = failures.get(key);
  if (!entry) return 0;
  const left = entry.first + WINDOW_MS - Date.now();
  if (left <= 0) {
    failures.delete(key);
    return 0;
  }
  return entry.count >= MAX_FAILURES ? Math.ceil(left / 60000) : 0;
}

export function recordLoginFailure(key: string) {
  const entry = failures.get(key);
  if (!entry || entry.first + WINDOW_MS < Date.now()) failures.set(key, { count: 1, first: Date.now() });
  else entry.count += 1;
}

export function clearLoginFailures(key: string) {
  failures.delete(key);
}
