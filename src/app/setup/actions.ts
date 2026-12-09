"use server";

import { sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { accounts, categories, households, users } from "@/db/schema";
import { createSession, hashPassword } from "@/lib/auth";
import { CURRENCIES, STARTER_EXPENSE_CATEGORIES, STARTER_INCOME_CATEGORIES, TIMEZONES } from "@/lib/defaults";
import type { FormState } from "@/components/form-bits";
import { echoValues } from "@/lib/form-values";

const SetupSchema = z.object({
  householdName: z.string().trim().min(1, "Give your household a name.").max(80),
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: z.email("Enter a valid email address.").trim().toLowerCase(),
  password: z.string().min(10, "Use at least 10 characters.").max(200),
  confirm: z.string(),
  currency: z.enum(CURRENCIES as [string, ...string[]]),
  timezone: z.enum(TIMEZONES as [string, ...string[]]),
});

export async function completeSetup(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = echoValues(formData, ["password", "confirm"]);
  const parsed = SetupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      fieldErrors[key] ??= issue.message;
    }
    return { error: "Check the highlighted fields.", fieldErrors, values };
  }
  const data = parsed.data;
  if (data.password !== data.confirm) {
    return { error: "Check the highlighted fields.", fieldErrors: { confirm: "The passwords don't match." }, values };
  }

  const passwordHash = await hashPassword(data.password);

  let ownerId: string | null = null;
  await db.transaction(async (tx) => {
    // Lock so two people can't finish setup at the same moment.
    await tx.execute(sql`lock table households in exclusive mode`);
    const existing = await tx.select({ id: households.id }).from(households).limit(1);
    if (existing.length) return;

    const [household] = await tx
      .insert(households)
      .values({ name: data.householdName, baseCurrency: data.currency, timezone: data.timezone })
      .returning();
    const [owner] = await tx
      .insert(users)
      .values({ householdId: household.id, name: data.name, email: data.email, passwordHash, role: "owner" })
      .returning();
    await tx.insert(categories).values([
      ...STARTER_EXPENSE_CATEGORIES.map((c, i) => ({
        householdId: household.id,
        name: c.name,
        color: c.color,
        essential: c.essential ?? false,
        kind: "expense" as const,
        sortOrder: i,
      })),
      ...STARTER_INCOME_CATEGORIES.map((c, i) => ({
        householdId: household.id,
        name: c.name,
        color: c.color,
        kind: "income" as const,
        sortOrder: i,
      })),
    ]);
    await tx.insert(accounts).values({
      householdId: household.id,
      ownerId: owner.id,
      name: "Cash wallet",
      type: "cash",
      currency: data.currency,
    });
    ownerId = owner.id;
  });

  if (!ownerId) redirect("/login");
  await createSession(ownerId);
  redirect("/?welcome=1");
}
