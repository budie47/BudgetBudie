// Money helpers that work on decimal strings ("83.85") so amounts never pass
// through floating-point arithmetic.

const SYMBOLS: Record<string, string> = {
  MYR: "RM",
  SGD: "S$",
  USD: "US$",
  THB: "฿",
  IDR: "Rp",
  PHP: "₱",
  BND: "B$",
  VND: "₫",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
  KRW: "₩",
  CNY: "CN¥",
  HKD: "HK$",
  TWD: "NT$",
  INR: "₹",
  AUD: "A$",
  NZD: "NZ$",
  CAD: "C$",
};

export function currencySymbol(currency: string): string {
  return SYMBOLS[currency] ?? currency;
}

/** Normalises a NUMERIC string from the database to exactly two decimals. */
export function toFixed2(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "0.00";
  const s = String(value).trim();
  const negative = s.startsWith("-");
  const [intPartRaw, fracRaw = ""] = s.replace(/^[-+]/, "").split(".");
  const intPart = intPartRaw.replace(/^0+(?=\d)/, "") || "0";
  // NUMERIC(14,2) never has more than two decimals; sums keep the same scale.
  const frac = (fracRaw + "00").slice(0, 2);
  const out = `${intPart}.${frac}`;
  return negative && out !== "0.00" ? `-${out}` : out;
}

function groupThousands(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** "1234.5" → "1,234.50" */
export function formatAmount(value: string | number | null | undefined): string {
  const fixed = toFixed2(value);
  const negative = fixed.startsWith("-");
  const [i, f] = fixed.replace("-", "").split(".");
  return `${negative ? "-" : ""}${groupThousands(i)}.${f}`;
}

/** "1234.5", "MYR" → "RM 1,234.50" */
export function formatMoney(value: string | number | null | undefined, currency = "MYR"): string {
  const fixed = toFixed2(value);
  const negative = fixed.startsWith("-");
  return `${negative ? "−" : ""}${currencySymbol(currency)} ${formatAmount(fixed.replace("-", ""))}`;
}

/** Adds decimal strings exactly, using whole sen as BigInt internally. */
export function sumAmounts(values: string[]): string {
  let total = BigInt(0);
  for (const v of values) total += toSen(v);
  return fromSen(total);
}

function toSen(value: string): bigint {
  const fixed = toFixed2(value);
  const sen = BigInt(fixed.replace("-", "").replace(".", ""));
  return fixed.startsWith("-") ? -sen : sen;
}

function fromSen(sen: bigint): string {
  const negative = sen < BigInt(0);
  const digits = (negative ? -sen : sen).toString().padStart(3, "0");
  return `${negative ? "-" : ""}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export function subtractAmounts(a: string, b: string): string {
  return fromSen(toSen(a) - toSen(b));
}

/** -1, 0 or 1, like a sort comparator. */
export function compareAmounts(a: string, b: string): number {
  const d = toSen(a) - toSen(b);
  return d === BigInt(0) ? 0 : d < BigInt(0) ? -1 : 1;
}

/** Splits an amount into equal parts, rounding down to the sen. */
export function divideAmount(value: string, parts: number): string {
  if (parts <= 0) return toFixed2(value);
  return fromSen(toSen(value) / BigInt(parts));
}

/**
 * Spreads `adjustment` (tax, service charge, rounding…) over `parts` in
 * proportion to their size, to the sen. Any leftover sen goes to the largest
 * part, so the results always add up exactly.
 */
export function allocateProportionally(parts: string[], adjustment: string): string[] {
  const sen = parts.map(toSen);
  const adj = toSen(adjustment);
  const total = sen.reduce((a, b) => a + b, BigInt(0));
  if (!parts.length) return [];
  if (total === BigInt(0)) return sen.map((_, i) => fromSen(i === 0 ? adj : BigInt(0)));
  const shares = sen.map((p) => (adj * p) / total);
  const remainder = adj - shares.reduce((a, b) => a + b, BigInt(0));
  let largest = 0;
  sen.forEach((p, i) => {
    if (p > sen[largest]) largest = i;
  });
  shares[largest] += remainder;
  return shares.map(fromSen);
}

/** Percentage of `part` in `whole`, for progress bars only. */
export function percentOf(part: string, whole: string): number {
  const w = toSen(whole);
  if (w <= BigInt(0)) return toSen(part) > BigInt(0) ? 100 : 0;
  return Number((toSen(part) * BigInt(1000)) / w) / 10;
}

export type ParsedAmount = { ok: true; value: string } | { ok: false; error: string };

/**
 * Parses what a person types into an amount field.
 * Accepts "83.85", "1,234.5", "RM 12" and returns a canonical "1234.50".
 */
export function parseAmount(input: string, opts: { allowNegative?: boolean; allowZero?: boolean } = {}): ParsedAmount {
  const cleaned = input.replace(/rm/i, "").replace(/[\s,]/g, "");
  if (cleaned === "") return { ok: false, error: "Enter an amount." };
  const match = /^([-+]?)(\d{1,12})(?:\.(\d{0,2}))?$/.exec(cleaned) ?? /^([-+]?)()\.(\d{1,2})$/.exec(cleaned);
  if (!match) return { ok: false, error: "Use numbers only, with up to 2 decimals, like 83.85." };
  const [, sign, intDigits, fracDigits = ""] = match;
  const value = toFixed2(`${sign === "-" ? "-" : ""}${intDigits || "0"}.${fracDigits}`);
  if (value.startsWith("-") && !opts.allowNegative) return { ok: false, error: "The amount can't be negative." };
  if (value === "0.00" && !opts.allowZero) return { ok: false, error: "The amount must be more than 0." };
  return { ok: true, value };
}

// ---- Exchange rates -----------------------------------------------------------
// Rates are decimal strings with up to 10 decimals ("0.1216970000"), worked on
// as BigInt so conversions are exact and round half up to the sen.

const RATE_SCALE = 10;
const RATE_ONE = BigInt(10) ** BigInt(RATE_SCALE);

function toScaled(value: string, scale: number): bigint {
  const s = String(value).trim();
  const negative = s.startsWith("-");
  const [i = "0", f = ""] = s.replace(/^[-+]/, "").split(".");
  const n = BigInt((i || "0") + (f + "0".repeat(scale)).slice(0, scale));
  return negative ? -n : n;
}

function fromScaled(n: bigint, scale: number): string {
  const negative = n < BigInt(0);
  const digits = (negative ? -n : n).toString().padStart(scale + 1, "0");
  return `${negative ? "-" : ""}${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}

function divRound(a: bigint, b: bigint): bigint {
  const negative = a < BigInt(0) !== b < BigInt(0);
  const [x, y] = [a < BigInt(0) ? -a : a, b < BigInt(0) ? -b : b];
  const q = (x * BigInt(2) + y) / (y * BigInt(2));
  return negative ? -q : q;
}

/** True for a usable rate: a positive decimal. */
export function isValidRate(rate: string | null | undefined): rate is string {
  return !!rate && /^\d{1,10}(\.\d{1,10})?$/.test(rate) && toScaled(rate, RATE_SCALE) > BigInt(0);
}

/** 450.00 THB at 0.1216970000 MYR per THB → "54.76". */
export function convertAmount(amount: string, rate: string): string {
  return fromSen(divRound(toSen(amount) * toScaled(rate, RATE_SCALE), RATE_ONE));
}

/** The rate implied by two amounts: 54.76 / 450.00 → "0.1216888889". */
export function impliedRate(amount: string, converted: string): string {
  const a = toSen(amount);
  if (a === BigInt(0)) return fromScaled(BigInt(0), RATE_SCALE);
  return fromScaled(divRound(toSen(converted) * RATE_ONE, a), RATE_SCALE);
}

/** a / b for two rates, e.g. a cross rate through ringgit. */
export function divideRates(a: string, b: string): string {
  const d = toScaled(b, RATE_SCALE);
  if (d === BigInt(0)) return fromScaled(BigInt(0), RATE_SCALE);
  return fromScaled(divRound(toScaled(a, RATE_SCALE) * RATE_ONE, d), RATE_SCALE);
}

/** Short form for showing a rate: 4 decimals, or 4 significant digits for tiny rates like IDR. */
export function formatRate(rate: string): string {
  const n = Number(rate);
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 0.01) return n.toFixed(4);
  return n.toPrecision(4).replace(/0+$/, "");
}
