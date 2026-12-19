"use server";

import { and, eq, inArray, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { categories, lineItems, receipts, transactions, users } from "@/db/schema";
import type { FormState } from "@/components/form-bits";
import { requireUser } from "@/lib/auth";
import { isValidDate, todayIn } from "@/lib/dates";
import { resolveBaseAmount } from "@/lib/fx";
import { allocateProportionally, compareAmounts, parseAmount, subtractAmounts, sumAmounts } from "@/lib/money";
import { chargedAmount, planCover, writeCover, type CoverPlan } from "@/lib/pots";
import { getVisibleAccount, isUuid } from "@/lib/queries";
import { deleteReceiptFile } from "@/lib/receipts";
import { getVisibleTrip } from "@/lib/trips";

const ItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  raw: z.string().max(300).optional().default(""),
  qty: z.number().positive().max(100000).nullable().optional(),
  amount: z.string(),
  categoryId: z.string().nullable(),
});

const PayloadSchema = z.object({
  merchant: z.string().trim().max(120),
  date: z.string(),
  accountId: z.string(),
  paidBy: z.string(),
  share: z.boolean(),
  total: z.string(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  // The total in the base currency when typed by hand; empty uses the day's rate.
  baseTotal: z.string().max(20).optional().default(""),
  tripId: z.string().optional().default(""),
  // Where money to pay the card comes from, when paid by credit card.
  setAside: z.string().max(60).optional().default(""),
  items: z.array(ItemSchema).max(200),
});

async function findOwnReceipt(householdId: string, userId: string, id: string) {
  if (!isUuid(id)) return null;
  const [r] = await db
    .select()
    .from(receipts)
    .where(and(eq(receipts.id, id), eq(receipts.householdId, householdId), eq(receipts.uploadedBy, userId)))
    .limit(1);
  return r ?? null;
}

/**
 * Saves a reviewed receipt as expense entries: one per category, each holding
 * its items. Tax, service charge, discounts and rounding are spread across the
 * entries in proportion, so together they add up to the receipt total.
 */
export async function saveReceipt(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, household } = await requireUser();
  if (user.role === "viewer") return { error: "Viewers can't save receipts." };
  const receipt = await findOwnReceipt(household.id, user.id, String(formData.get("receiptId") ?? ""));
  if (!receipt || receipt.status === "saved") return { error: "This receipt was already saved or no longer exists." };

  let payload: z.infer<typeof PayloadSchema>;
  try {
    payload = PayloadSchema.parse(JSON.parse(String(formData.get("payload") ?? "{}")));
  } catch {
    return { error: "Something in the form isn't right. Check the items and try again." };
  }

  if (!isValidDate(payload.date)) return { error: "Choose the receipt date." };
  const account = isUuid(payload.accountId) ? await getVisibleAccount(household.id, user.id, payload.accountId) : null;
  if (!account || account.archived || account.type === "loan") return { error: "Choose the account you paid from." };
  const total = parseAmount(payload.total);
  if (!total.ok) return { error: `Total: ${total.error}` };
  const base = household.baseCurrency;
  const currency = payload.currency;
  if (currency !== account.currency && account.currency !== base) {
    return { error: `${account.name} is in ${account.currency}. Choose ${account.currency}, or pay from a ${base} account.` };
  }
  const converted = await resolveBaseAmount({
    householdId: household.id,
    base,
    currency,
    amount: total.value,
    date: payload.date,
    typed: payload.baseTotal,
  });
  if (!converted.ok) return { error: converted.error };
  const trip = payload.tripId && isUuid(payload.tripId) ? await getVisibleTrip(household.id, user.id, payload.tripId) : null;
  if (payload.tripId && !trip) return { error: "Choose the trip again." };

  let paidBy = user.id;
  if (payload.paidBy && payload.paidBy !== user.id) {
    const [member] = isUuid(payload.paidBy)
      ? await db.select().from(users).where(and(eq(users.id, payload.paidBy), eq(users.householdId, household.id))).limit(1)
      : [];
    if (!member || member.disabled) return { error: "Choose who paid." };
    paidBy = member.id;
  }

  const items: { name: string; raw: string; qty: number | null; amount: string; categoryId: string | null }[] = [];
  for (const [i, item] of payload.items.entries()) {
    const amount = parseAmount(item.amount, { allowNegative: true });
    if (!amount.ok) return { error: `Item ${i + 1} (${item.name}): ${amount.error}` };
    items.push({ name: item.name, raw: item.raw, qty: item.qty ?? null, amount: amount.value, categoryId: item.categoryId || null });
  }

  const categoryIds = [...new Set(items.map((i) => i.categoryId).filter((c): c is string => !!c))];
  if (categoryIds.length) {
    const found = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.householdId, household.id), eq(categories.kind, "expense"), inArray(categories.id, categoryIds)));
    if (found.length !== categoryIds.length) return { error: "One of the categories no longer exists. Choose again." };
  }

  // Group items by category; with no items, the whole total is one entry.
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    const key = item.categoryId ?? "";
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const keys = groups.size ? [...groups.keys()] : [""];
  const subtotals = keys.map((k) => sumAmounts((groups.get(k) ?? []).map((i) => i.amount)));
  const adjustment = subtractAmounts(total.value, sumAmounts(subtotals));
  const shares = allocateProportionally(subtotals, adjustment);
  const amounts = subtotals.map((s, i) => sumAmounts([s, shares[i]]));
  if (amounts.some((a) => compareAmounts(a, "0") <= 0)) {
    return { error: "A category would end up at 0 or less. Check the item amounts and the total." };
  }
  // Each entry's share of the total in the base currency, adding up exactly.
  const baseAmounts = currency === base ? amounts : allocateProportionally(amounts, converted.baseAmount);

  let aside: CoverPlan | null = null;
  if (payload.setAside && account.type === "credit_card") {
    const planned = await planCover({
      householdId: household.id,
      userId: user.id,
      today: todayIn(household.timezone),
      cardId: account.id,
      amount: chargedAmount({ amount: total.value, currency, baseAmount: converted.baseAmount }, account),
      raw: payload.setAside,
    });
    if (!planned.ok) return { error: planned.error };
    aside = planned.plan;
  }

  const shared = account.visibility === "household" || payload.share;
  const merchant = payload.merchant || null;
  const adjustmentNote =
    adjustment !== "0.00" ? `Includes ${adjustment.startsWith("-") ? "−" : "+"}${adjustment.replace("-", "")} for tax, charges, discounts or rounding, shared across categories.` : null;

  await db.transaction(async (tx) => {
    for (const [i, key] of keys.entries()) {
      const [entry] = await tx
        .insert(transactions)
        .values({
          householdId: household.id,
          type: "expense",
          amount: amounts[i],
          currency,
          baseAmount: baseAmounts[i],
          fxRate: converted.fxRate,
          tripId: trip?.id ?? null,
          occurredOn: payload.date,
          accountId: account.id,
          categoryId: key || null,
          merchant,
          note: keys.length > 1 || adjustmentNote ? [keys.length > 1 ? "Part of a split receipt." : null, adjustmentNote].filter(Boolean).join(" ") : null,
          visibility: shared ? "household" : "private",
          receiptId: receipt.id,
          paidBy,
          createdBy: user.id,
        })
        .returning({ id: transactions.id });
      if (aside) {
        const values = { amount: amounts[i], currency, baseAmount: baseAmounts[i] };
        await writeCover(
          tx,
          user.id,
          {
            id: entry.id,
            householdId: household.id,
            amount: chargedAmount(values, account),
            baseAmount: baseAmounts[i],
            fxRate: converted.fxRate,
            occurredOn: payload.date,
            label: merchant,
          },
          aside,
        );
      }
      const groupItems = groups.get(key) ?? [];
      if (groupItems.length) {
        await tx.insert(lineItems).values(
          groupItems.map((item, n) => ({
            transactionId: entry.id,
            name: item.name,
            rawText: item.raw || null,
            quantity: item.qty === null ? null : String(item.qty),
            amount: item.amount,
            sortOrder: n,
          })),
        );
      }
    }
    await tx.update(receipts).set({ status: "saved" }).where(and(eq(receipts.id, receipt.id), ne(receipts.status, "saved")));
  });

  revalidatePath("/", "layout");
  redirect(`/receipts/${receipt.id}?saved=1`);
}

export async function rereadReceipt(formData: FormData) {
  const { user, household } = await requireUser();
  const receipt = await findOwnReceipt(household.id, user.id, String(formData.get("id") ?? ""));
  if (receipt && receipt.status !== "saved") {
    await db.update(receipts).set({ status: "queued", error: null }).where(eq(receipts.id, receipt.id));
  }
  revalidatePath("/receipts");
  redirect(`/receipts/${receipt?.id ?? ""}`);
}

export async function discardReceipt(formData: FormData) {
  const { user, household } = await requireUser();
  const receipt = await findOwnReceipt(household.id, user.id, String(formData.get("id") ?? ""));
  if (receipt && receipt.status !== "saved") {
    await db.delete(receipts).where(eq(receipts.id, receipt.id));
    await deleteReceiptFile(receipt.filePath);
  }
  revalidatePath("/", "layout");
  redirect("/receipts?discarded=1");
}
