import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { apiTokens, households, users } from "@/db/schema";
import type { CurrentUser } from "./auth";

/** Most tokens one person can have at a time. */
export const MAX_TOKENS = 10;
// Recording every request would mean a write per tool call.
const LAST_USED_EVERY_MS = 5 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a token and returns it. This is the only time the raw token exists. */
export async function createApiToken(userId: string, name: string): Promise<string> {
  const token = `bb_${randomBytes(32).toString("base64url")}`;
  await db.insert(apiTokens).values({ userId, name, tokenHash: hashToken(token) });
  return token;
}

export async function getApiTokens(userId: string) {
  return db
    .select({ id: apiTokens.id, name: apiTokens.name, createdAt: apiTokens.createdAt, lastUsedAt: apiTokens.lastUsedAt })
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt));
}

export async function revokeApiToken(userId: string, id: string) {
  await db.delete(apiTokens).where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId)));
}

export async function revokeAllApiTokens(userId: string) {
  await db.delete(apiTokens).where(eq(apiTokens.userId, userId));
}

/** The person a request's `Authorization: Bearer` token belongs to, or null. */
export async function authenticateBearer(header: string | null): Promise<CurrentUser | null> {
  const match = /^Bearer\s+(bb_[A-Za-z0-9_-]{43})\s*$/.exec(header ?? "");
  if (!match) return null;
  const [row] = await db
    .select({ token: apiTokens, user: users, household: households })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .innerJoin(households, eq(households.id, users.householdId))
    .where(eq(apiTokens.tokenHash, hashToken(match[1])))
    .limit(1);
  if (!row || row.user.disabled) return null;
  const now = Date.now();
  if (!row.token.lastUsedAt || now - row.token.lastUsedAt.getTime() > LAST_USED_EVERY_MS) {
    await db.update(apiTokens).set({ lastUsedAt: new Date(now) }).where(eq(apiTokens.id, row.token.id));
  }
  return { user: row.user, household: row.household };
}
