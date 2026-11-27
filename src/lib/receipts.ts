import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, exists, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { accounts, receipts, transactions } from "@/db/schema";
import type { ParsedReceipt, TotalsCheck } from "./receipt-parser";

export const RECEIPTS_DIR = process.env.RECEIPTS_DIR ?? "/data/receipts";
export const MAX_RECEIPT_BYTES = 20 * 1024 * 1024;

/** What the reader suggests, stored on the receipt until someone reviews it. */
export type ReceiptDraft = Omit<ParsedReceipt, "items"> & {
  items: (ParsedReceipt["items"][number] & { categoryId: string | null })[];
  check: TotalsCheck;
};

/** Works out the file type from its first bytes, not from what the browser claims. */
export function detectFileType(bytes: Uint8Array): { mime: string; ext: string } | null {
  const b = bytes;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") {
    return { mime: "image/webp", ext: "webp" };
  }
  if (String.fromCharCode(...b.slice(0, 5)) === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  const brand = String.fromCharCode(...b.slice(4, 12));
  if (brand.startsWith("ftyp") && /heic|heix|hevc|mif1|msf1|heif/.test(brand.slice(4))) {
    return { mime: "image/heic", ext: "heic" };
  }
  return null;
}

export async function storeReceiptFile(householdId: string, bytes: Uint8Array, ext: string): Promise<string> {
  const now = new Date();
  const rel = path.join(
    householdId,
    String(now.getUTCFullYear()),
    String(now.getUTCMonth() + 1).padStart(2, "0"),
    `${randomUUID()}.${ext}`,
  );
  const full = path.join(RECEIPTS_DIR, rel);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, bytes, { flag: "wx" });
  return rel;
}

export async function deleteReceiptFile(rel: string) {
  const full = path.resolve(RECEIPTS_DIR, rel);
  if (!full.startsWith(path.resolve(RECEIPTS_DIR) + path.sep)) return;
  await unlink(full).catch(() => undefined);
}

export function receiptFullPath(rel: string): string | null {
  const full = path.resolve(RECEIPTS_DIR, rel);
  return full.startsWith(path.resolve(RECEIPTS_DIR) + path.sep) ? full : null;
}

/**
 * A receipt is visible to whoever uploaded it, and to anyone who can see an
 * entry saved from it.
 */
export function receiptVisibleTo(userId: string): SQL {
  return or(
    eq(receipts.uploadedBy, userId),
    exists(
      db
        .select({ one: sql`1` })
        .from(transactions)
        .innerJoin(accounts, eq(accounts.id, transactions.accountId))
        .where(
          and(
            eq(transactions.receiptId, receipts.id),
            or(
              eq(transactions.createdBy, userId),
              eq(transactions.visibility, "household"),
              eq(accounts.ownerId, userId),
              eq(accounts.visibility, "household"),
            ),
          ),
        ),
    ),
  )!;
}

export async function getVisibleReceipt(householdId: string, userId: string, id: string) {
  const [row] = await db
    .select()
    .from(receipts)
    .where(and(eq(receipts.id, id), eq(receipts.householdId, householdId), receiptVisibleTo(userId)))
    .limit(1);
  return row ?? null;
}
