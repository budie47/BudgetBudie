import "server-only";
import { and, desc, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { transactions, type Account } from "@/db/schema";
import { parseCsv, parseCsvDate } from "./csv";
import { getRate, resolveBaseAmount } from "./fx";
import { convertAmount, divideRates, parseAmount } from "./money";
import { suggestFromKeywords, suggestFromShop } from "./receipt-categories";

export const IMPORT_FIELDS = [
  ["date", "Date"],
  ["amount", "Amount"],
  ["debit", "Money out (debit)"],
  ["credit", "Money in (credit)"],
  ["type", "Type"],
  ["merchant", "Shop, payee or description"],
  ["category", "Category"],
  ["account", "Account"],
  ["toAccount", "To account (transfers)"],
  ["currency", "Currency"],
  ["baseAmount", "Amount in base currency"],
  ["amountReceived", "Amount received (transfers)"],
  ["note", "Note"],
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number][0];
export type Mapping = Partial<Record<ImportField, number>>;

/** Guesses which column holds what from the header names, in English or Malay. */
export function guessMapping(headers: string[], base: string): Mapping {
  const mapping: Mapping = {};
  const tests: [ImportField, RegExp][] = [
    ["baseAmount", new RegExp(`^amount \\(${base}\\)$`, "i")],
    ["amountReceived", /^amount received$/i],
    ["toAccount", /^to account$/i],
    ["date", /^(date|tarikh|transaction date|trans\.? date|posting date|value date|txn date)$/i],
    ["amount", /^(amount|amaun|jumlah|transaction amount|amount \(.*\))$/i],
    ["debit", /(debit|withdrawal|keluar|money out|^dr$)/i],
    ["credit", /(credit|deposit|masuk|money in|^cr$)/i],
    ["type", /^(type|jenis)$/i],
    ["merchant", /(description|keterangan|details|merchant|shop|payee|narration|particulars|butiran|beneficiary)/i],
    ["category", /(category|kategori)/i],
    ["account", /^(account|akaun)$/i],
    ["currency", /^(currency|mata wang|ccy)$/i],
    ["note", /^(note|notes|nota|memo|reference|ref|remarks)$/i],
  ];
  headers.forEach((h, i) => {
    const name = h.trim();
    const hit = tests.find(([field, re]) => re.test(name) && mapping[field] === undefined && !Object.values(mapping).includes(i));
    if (hit) mapping[hit[0]] = i;
  });
  if (mapping.date === undefined) {
    const i = headers.findIndex((h) => /date|tarikh/i.test(h));
    if (i >= 0) mapping.date = i;
  }
  return mapping;
}

type EntryType = "expense" | "income" | "transfer";

export type ImportOptions = { mapping: Mapping; defaultAccountId: string; flipSign: boolean };

export type ImportRow = {
  line: number;
  status: "ready" | "duplicate" | "error";
  message?: string;
  values?: typeof transactions.$inferInsert;
  /** For the preview. */
  date?: string;
  type?: string;
  amount?: string;
  currency?: string;
  account?: string;
  merchant?: string;
  category?: string | null;
};

/** Reads an amount as banks write it: "1,234.50", "RM 12", "(12.50)", "12.50 DR". */
function readAmount(raw: string): { value: string; negative: boolean } | null {
  let s = raw.trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (/\s*(dr|db)$/i.test(s)) {
    negative = true;
    s = s.replace(/\s*(dr|db)$/i, "");
  } else s = s.replace(/\s*cr$/i, "");
  s = s.replace(/^[A-Z]{3}\s*/i, "").replace(/^(rm|s\$|us\$|\$|£|€|฿|rp)\s*/i, "");
  const parsed = parseAmount(s, { allowNegative: true, allowZero: true });
  if (!parsed.ok) return null;
  if (parsed.value.startsWith("-")) negative = !negative;
  return { value: parsed.value.replace("-", ""), negative };
}

/** Undoes the ' that exports put before text starting with = + - @. */
function cleanText(s: string) {
  return s.replace(/^'(?=[=+\-@])/, "").trim();
}

export async function analyseImport(opts: {
  csv: string;
  options: ImportOptions;
  householdId: string;
  userId: string;
  base: string;
  accounts: Account[];
  categories: { id: string; name: string; kind: "expense" | "income" }[];
}): Promise<{ headers: string[]; rows: ImportRow[] }> {
  const table = parseCsv(opts.csv);
  const headers = table[0] ?? [];
  const body = table.slice(1);
  const m = opts.options.mapping;
  const get = (row: string[], f: ImportField) => (m[f] === undefined ? "" : (row[m[f]!] ?? "").trim());
  const byName = new Map(opts.accounts.map((a) => [a.name.toLowerCase(), a]));
  const fallback = opts.accounts.find((a) => a.id === opts.options.defaultAccountId);
  const rows: ImportRow[] = [];

  for (const [i, row] of body.entries()) {
    const line = i + 2;
    const fail = (message: string): ImportRow => ({ line, status: "error", message });
    const date = parseCsvDate(get(row, "date"));
    if (!date) {
      rows.push(fail(`Date "${get(row, "date")}" isn't one BudgetBudie can read`));
      continue;
    }

    // Type and amount, from a type column, debit and credit columns, or the sign.
    let type: EntryType | null = null as EntryType | null;
    let amount: string | null = null;
    const rawType = get(row, "type").toLowerCase();
    if (m.debit !== undefined || m.credit !== undefined) {
      const debit = readAmount(get(row, "debit"));
      const credit = readAmount(get(row, "credit"));
      if (debit && Number(debit.value) > 0) [type, amount] = ["expense", debit.value];
      else if (credit && Number(credit.value) > 0) [type, amount] = ["income", credit.value];
    } else {
      const a = readAmount(get(row, "amount"));
      if (a) {
        amount = a.value;
        if (["expense", "income", "transfer"].includes(rawType)) type = rawType as EntryType;
        else if (/^(debit|dr|db|out|keluar)$/.test(rawType)) type = "expense";
        else if (/^(credit|cr|in|masuk)$/.test(rawType)) type = "income";
        else type = a.negative !== opts.options.flipSign ? "expense" : "income";
      }
    }
    if (!type || !amount || Number(amount) === 0) {
      rows.push(fail("No amount"));
      continue;
    }

    const accountName = get(row, "account");
    const account = accountName ? byName.get(accountName.toLowerCase()) : fallback;
    if (!account) {
      rows.push(fail(accountName ? `No account called "${accountName}"` : "Choose an account for rows without one"));
      continue;
    }
    if (account.archived) {
      rows.push(fail(`${account.name} is archived`));
      continue;
    }

    const merchant = cleanText(get(row, "merchant")).slice(0, 120) || null;
    const note = cleanText(get(row, "note")).slice(0, 500) || null;
    const preview = { line, date, type, amount, account: account.name, merchant: merchant ?? "" };

    if (type === "transfer") {
      const toName = get(row, "toAccount");
      const to = toName ? byName.get(toName.toLowerCase()) : undefined;
      if (!to || to.id === account.id) {
        rows.push({ ...fail(toName ? `No account called "${toName}"` : "A transfer needs a To account"), ...preview });
        continue;
      }
      let toAmount = amount;
      if (to.currency !== account.currency) {
        const received = readAmount(get(row, "amountReceived"));
        if (received && Number(received.value) > 0) toAmount = received.value;
        else {
          const [fr, tr] = await Promise.all([
            getRate(opts.householdId, account.currency, opts.base, date),
            getRate(opts.householdId, to.currency, opts.base, date),
          ]);
          if (!fr || !tr) {
            rows.push({ ...fail(`No rate to turn ${account.currency} into ${to.currency}; add an Amount received column`), ...preview });
            continue;
          }
          toAmount = convertAmount(amount, divideRates(fr.rate, tr.rate));
        }
      }
      let baseAmount = amount;
      let fxRate: string | null = null;
      if (account.currency !== opts.base) {
        if (to.currency === opts.base) baseAmount = toAmount;
        else {
          const r = await resolveBaseAmount({ householdId: opts.householdId, base: opts.base, currency: account.currency, amount, date });
          if (!r.ok) {
            rows.push({ ...fail(r.error), ...preview });
            continue;
          }
          ({ baseAmount, fxRate } = r);
        }
      }
      rows.push({
        ...preview,
        status: "ready",
        currency: account.currency,
        category: null,
        values: {
          householdId: opts.householdId,
          type,
          amount,
          currency: account.currency,
          baseAmount,
          fxRate,
          occurredOn: date,
          accountId: account.id,
          toAccountId: to.id,
          toAmount,
          note: note ?? merchant,
          visibility: account.visibility === "household" && to.visibility === "household" ? "household" : "private",
          paidBy: opts.userId,
          createdBy: opts.userId,
        },
      });
      continue;
    }

    const currency = (get(row, "currency") || account.currency).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency) || (currency !== account.currency && account.currency !== opts.base)) {
      rows.push({ ...fail(`${account.name} is in ${account.currency}, not ${currency}`), ...preview });
      continue;
    }
    const typedBase = readAmount(get(row, "baseAmount"));
    const converted = await resolveBaseAmount({
      householdId: opts.householdId,
      base: opts.base,
      currency,
      amount,
      date,
      typed: typedBase && Number(typedBase.value) > 0 ? typedBase.value : null,
    });
    if (!converted.ok) {
      rows.push({ ...fail(converted.error), ...preview });
      continue;
    }
    const categoryName = get(row, "category").toLowerCase();
    const category = categoryName ? opts.categories.find((c) => c.kind === type && c.name.toLowerCase() === categoryName) : undefined;
    rows.push({
      ...preview,
      status: "ready",
      currency,
      category: category?.name ?? (categoryName ? null : ""),
      message: categoryName && !category ? `No ${type} category called "${get(row, "category")}"; saved without one` : undefined,
      values: {
        householdId: opts.householdId,
        type,
        amount,
        currency,
        baseAmount: converted.baseAmount,
        fxRate: converted.fxRate,
        occurredOn: date,
        accountId: account.id,
        categoryId: category?.id ?? null,
        merchant,
        note,
        visibility: account.visibility === "household" ? "household" : "private",
        paidBy: opts.userId,
        createdBy: opts.userId,
      },
    });
  }

  await suggestMissingCategories(rows, opts.householdId, opts.categories);
  await markDuplicates(rows);
  return { headers, rows };
}

/**
 * Bank statements don't have categories, so rows without one get the
 * category last used for the same shop, or one guessed from the shop's name
 * (PETRONAS is Petrol & toll), the same way scanned receipts do.
 */
async function suggestMissingCategories(
  rows: ImportRow[],
  householdId: string,
  categories: { id: string; name: string; kind: "expense" | "income" }[],
) {
  const open = rows.filter((r) => r.values && !r.values.categoryId && r.values.merchant && r.values.type !== "transfer" && r.category === "");
  if (!open.length) return;
  const names = [...new Set(open.map((r) => r.values!.merchant!.toLowerCase()))];
  const past = await db
    .select({ merchant: sql<string>`lower(${transactions.merchant})`, categoryId: transactions.categoryId, type: transactions.type })
    .from(transactions)
    .where(and(eq(transactions.householdId, householdId), isNotNull(transactions.categoryId), inArray(sql`lower(${transactions.merchant})`, names)))
    .orderBy(desc(transactions.createdAt))
    .limit(2000);
  for (const r of open) {
    const type = r.values!.type as "expense" | "income";
    const merchant = r.values!.merchant!;
    const fromHistory = past.find((p) => p.merchant === merchant.toLowerCase() && p.type === type)?.categoryId;
    const guessName = type === "expense" ? (suggestFromShop(merchant) ?? suggestFromKeywords(merchant)) : /salary|gaji|payroll/i.test(merchant) ? "Salary" : null;
    const guess = categories.find((c) => c.kind === type && c.name.toLowerCase() === guessName?.toLowerCase())?.id;
    const id = categories.some((c) => c.id === fromHistory) ? fromHistory : guess;
    if (id) {
      r.values!.categoryId = id;
      r.category = categories.find((c) => c.id === id)!.name;
    }
  }
}

/**
 * An entry already in the same account on the same day, with the same type
 * and amount, is a duplicate. Counted one for one, so two identical coffees
 * in the file against one already saved import just one more.
 */
async function markDuplicates(rows: ImportRow[]) {
  const ready = rows.filter((r) => r.status === "ready" && r.values);
  if (!ready.length) return;
  const dates = ready.map((r) => r.values!.occurredOn).sort();
  const existing = await db
    .select({ accountId: transactions.accountId, occurredOn: transactions.occurredOn, type: transactions.type, amount: transactions.amount })
    .from(transactions)
    .where(
      and(
        inArray(transactions.accountId, [...new Set(ready.map((r) => r.values!.accountId))]),
        gte(transactions.occurredOn, dates[0]),
        lte(transactions.occurredOn, dates[dates.length - 1]),
      ),
    );
  const key = (a: { accountId: string; occurredOn: string; type: string; amount: string }) => `${a.accountId}|${a.occurredOn}|${a.type}|${a.amount}`;
  const counts = new Map<string, number>();
  for (const e of existing) counts.set(key(e), (counts.get(key(e)) ?? 0) + 1);
  for (const r of ready) {
    const k = key({ ...r.values!, type: r.values!.type!, amount: r.values!.amount });
    const n = counts.get(k) ?? 0;
    if (n > 0) {
      r.status = "duplicate";
      r.message = "Already in BudgetBudie";
      counts.set(k, n - 1);
    }
  }
}
