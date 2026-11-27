// No "server-only" import: the recurring bills job loads this outside React.
import { and, desc, eq, gte, isNotNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { exchangeRates, transactions } from "@/db/schema";
import { addDays } from "./dates";
import { convertAmount, currencySymbol, divideRates, impliedRate, isValidRate, parseAmount } from "./money";

// Exchange rates come from Bank Negara Malaysia's public API: the 12:00 noon
// middle rate, published on business days. Only a currency code and a month
// are sent. Set FX_SOURCE=off to never fetch rates; amounts in other
// currencies then use your last rate for that currency, or the RM amount you type.

const BNM_URL = "https://api.bnm.gov.my/public/exchange-rate";
const BNM_CURRENCIES = new Set([
  "USD", "EUR", "JPY", "GBP", "SGD", "AUD", "CAD", "CNY", "CHF", "THB", "IDR", "VND", "KHR", "MMK",
  "PHP", "BND", "KRW", "HKD", "TWD", "INR", "PKR", "NPR", "SAR", "AED", "EGP", "NZD",
]);

export function fxEnabled(): boolean {
  return process.env.FX_SOURCE !== "off";
}

export type Rate = {
  /** Base currency per 1 unit of the currency. */
  rate: string;
  /** The day the rate is for, which can be a few days earlier at weekends and holidays. */
  date: string;
  source: "same" | "bnm" | "last_used";
};

// Fetch each currency-month at most once an hour, so weekends (which have no
// rate) and an unreachable API don't cause a request on every page load.
const lastFetch = new Map<string, number>();

async function fetchBnmMonth(currency: string, month: string): Promise<void> {
  const key = `${currency}:${month}`;
  const last = lastFetch.get(key);
  if (last && Date.now() - last < 60 * 60 * 1000) return;
  lastFetch.set(key, Date.now());
  const [y, m] = month.split("-").map(Number);
  try {
    const res = await fetch(`${BNM_URL}/${currency}/year/${y}/month/${m}?session=1200`, {
      headers: { Accept: "application/vnd.BNM.API.v1+json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return;
    const body = (await res.json()) as {
      data?: { unit?: number; rate?: { date?: string; middle_rate?: number }[] };
    };
    const unit = body.data?.unit ?? 1;
    const rows = (body.data?.rate ?? [])
      .filter((r) => r.date && typeof r.middle_rate === "number" && r.middle_rate > 0)
      .map((r) => ({
        currency,
        date: r.date!,
        myrPerUnit: divideRates(r.middle_rate!.toFixed(6), String(unit)),
        source: "bnm",
      }));
    if (rows.length) await db.insert(exchangeRates).values(rows).onConflictDoNothing();
  } catch (err) {
    console.warn(`[budgetbudie] couldn't fetch the ${currency} rate from Bank Negara:`, (err as Error).message);
  }
}

async function cachedMyrRate(currency: string, date: string) {
  const [row] = await db
    .select()
    .from(exchangeRates)
    .where(and(eq(exchangeRates.currency, currency), lte(exchangeRates.date, date), gte(exchangeRates.date, addDays(date, -10))))
    .orderBy(desc(exchangeRates.date))
    .limit(1);
  return row ?? null;
}

/** Ringgit per 1 unit of `currency` on `date`, or the closest business day before it. */
async function myrRate(currency: string, date: string): Promise<{ value: string; date: string } | null> {
  if (currency === "MYR") return { value: "1", date };
  // No rates exist for the future; use the latest one.
  const today = new Date().toISOString().slice(0, 10);
  const day = date > today ? today : date;
  let row = await cachedMyrRate(currency, day);
  if ((!row || row.date !== day) && fxEnabled() && BNM_CURRENCIES.has(currency)) {
    await fetchBnmMonth(currency, day.slice(0, 7));
    // Early in a month, the closest rate may be in the month before.
    if (Number(day.slice(8, 10)) <= 10) await fetchBnmMonth(currency, addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7));
    row = await cachedMyrRate(currency, day);
  }
  return row ? { value: row.myrPerUnit, date: row.date } : null;
}

/**
 * The rate to convert `currency` into `base` on `date`. Uses Bank Negara's
 * rate when it can, otherwise the rate from the household's most recent entry
 * in that currency.
 */
export async function getRate(householdId: string, currency: string, base: string, date: string): Promise<Rate | null> {
  if (currency === base) return { rate: "1", date, source: "same" };
  const [from, to] = await Promise.all([myrRate(currency, date), myrRate(base, date)]);
  if (from && to) return { rate: divideRates(from.value, to.value), date: from.date, source: "bnm" };

  const [last] = await db
    .select({ rate: transactions.fxRate, date: transactions.occurredOn })
    .from(transactions)
    .where(and(eq(transactions.householdId, householdId), eq(transactions.currency, currency), isNotNull(transactions.fxRate)))
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
    .limit(1);
  return last?.rate && isValidRate(last.rate) ? { rate: last.rate, date: last.date, source: "last_used" } : null;
}

export type BaseAmount = { ok: true; baseAmount: string; fxRate: string | null } | { ok: false; error: string };

/**
 * Works out an entry's amount in the base currency. `typed` is the amount in
 * RM the person entered themselves, for example from a card statement; when
 * it's empty the day's rate is used.
 */
export async function resolveBaseAmount(opts: {
  householdId: string;
  base: string;
  currency: string;
  amount: string;
  date: string;
  typed?: string | null;
}): Promise<BaseAmount> {
  if (opts.currency === opts.base) return { ok: true, baseAmount: opts.amount, fxRate: null };
  if (opts.typed && opts.typed.trim()) {
    const typed = parseAmount(opts.typed);
    if (!typed.ok) return { ok: false, error: typed.error };
    return { ok: true, baseAmount: typed.value, fxRate: impliedRate(opts.amount, typed.value) };
  }
  const rate = await getRate(opts.householdId, opts.currency, opts.base, opts.date);
  if (!rate) return { ok: false, error: `There's no ${opts.currency} rate yet. Type the amount in ${currencySymbol(opts.base)}.` };
  return { ok: true, baseAmount: convertAmount(opts.amount, rate.rate), fxRate: rate.rate };
}
