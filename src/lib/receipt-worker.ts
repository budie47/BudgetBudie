import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { categories, households, lineItems, receipts, transactions } from "@/db/schema";
import { suggestCategories } from "./receipt-categories";
import { checkTotals, parseReceipt, type OcrLine } from "./receipt-parser";
import { RECEIPTS_DIR, type ReceiptDraft } from "./receipts";

// Reads queued receipts one at a time in the background. BudgetBudie runs as
// a single app container, so one loop in this process is enough.

const READER_URL = process.env.READER_URL ?? "http://reader:8000";
const POLL_MS = 3000;
let started = false;

export function startReceiptWorker() {
  if (started || process.env.RECEIPT_READER === "off") return;
  started = true;
  const tick = async () => {
    try {
      while (await processNext()) {
        // keep going while there's work
      }
    } catch (err) {
      console.error("[receipts] worker error:", err);
    } finally {
      setTimeout(tick, POLL_MS);
    }
  };
  // Anything left "reading" by a restart goes back in the queue.
  db.update(receipts)
    .set({ status: "queued" })
    .where(eq(receipts.status, "reading"))
    .then(() => setTimeout(tick, 1000))
    .catch((err) => console.error("[receipts] couldn't start worker:", err));
  console.log(`[receipts] reading receipts with ${READER_URL}`);
}

async function processNext(): Promise<boolean> {
  const claimed = await db.execute<{ id: string; household_id: string; file_path: string }>(sql`
    update receipts set status = 'reading', error = null
    where id = (select id from receipts where status = 'queued' order by created_at limit 1 for update skip locked)
    returning id, household_id, file_path`);
  const row = claimed.rows[0];
  if (!row) return false;

  const started = Date.now();
  try {
    const bytes = await readFile(path.join(RECEIPTS_DIR, row.file_path));
    let res: Response;
    try {
      res = await fetch(`${READER_URL}/ocr`, { method: "POST", body: bytes, signal: AbortSignal.timeout(5 * 60_000) });
    } catch {
      throw new Error("Couldn't reach the receipt reader. Check that the reader container is running.");
    }
    const ocr = (await res.json()) as { lines?: OcrLine[]; error?: string; ms?: number };
    if (!res.ok || !ocr.lines) throw new Error(ocr.error ?? `The reader returned an error (${res.status}).`);
    if (!ocr.lines.length) throw new Error("No text found. Try a sharper, well-lit photo with the whole receipt in view.");

    const draft = await buildDraft(row.household_id, ocr.lines);
    await db
      .update(receipts)
      .set({ status: "ready", ocr, draft, readMs: Date.now() - started, readAt: new Date() })
      .where(eq(receipts.id, row.id));
    console.log(`[receipts] read ${row.id} in ${Date.now() - started} ms: ${draft.items.length} items`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db
      .update(receipts)
      .set({ status: "failed", error: message, readMs: Date.now() - started, readAt: new Date() })
      .where(eq(receipts.id, row.id));
    console.warn(`[receipts] couldn't read ${row.id}: ${message}`);
  }
  return true;
}

async function buildDraft(householdId: string, lines: OcrLine[]): Promise<ReceiptDraft> {
  const [household] = await db.select().from(households).where(eq(households.id, householdId)).limit(1);
  const parsed = parseReceipt(lines, household?.baseCurrency ?? "MYR");
  const cats = await db
    .select({ id: categories.id, name: categories.name })
    .from(categories)
    .where(and(eq(categories.householdId, householdId), eq(categories.kind, "expense"), eq(categories.archived, false)));
  const history = await loadHistory(householdId, parsed.items.map((i) => i.name), parsed.merchant);
  const suggestions = suggestCategories(parsed.items, parsed.merchant, cats, history);
  return {
    ...parsed,
    items: parsed.items.map((item, i) => ({ ...item, categoryId: suggestions[i] })),
    check: checkTotals(parsed),
  };
}

/** The categories this household last used for these item names and this shop. */
async function loadHistory(householdId: string, names: string[], merchant: string | null) {
  const history = new Map<string, string>();
  const lowered = [...new Set(names.map((n) => n.toLowerCase()))];
  if (lowered.length) {
    const rows = await db
      .select({ name: sql<string>`lower(${lineItems.name})`, categoryId: transactions.categoryId })
      .from(lineItems)
      .innerJoin(transactions, eq(transactions.id, lineItems.transactionId))
      .where(
        and(
          eq(transactions.householdId, householdId),
          isNotNull(transactions.categoryId),
          inArray(sql`lower(${lineItems.name})`, lowered),
        ),
      )
      .orderBy(desc(transactions.createdAt))
      .limit(500);
    for (const r of rows) if (r.categoryId && !history.has(r.name)) history.set(r.name, r.categoryId);
  }
  if (merchant) {
    const [shop] = await db
      .select({ categoryId: transactions.categoryId })
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, householdId),
          isNotNull(transactions.categoryId),
          sql`lower(${transactions.merchant}) = ${merchant.toLowerCase()}`,
        ),
      )
      .orderBy(desc(transactions.createdAt))
      .limit(1);
    if (shop?.categoryId) history.set(`shop:${merchant.toLowerCase()}`, shop.categoryId);
  }
  return history;
}
