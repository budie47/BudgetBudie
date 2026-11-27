// Money helpers that work on decimal strings ("83.85") so amounts never pass
// through floating-point arithmetic.

const SYMBOLS: Record<string, string> = {
  MYR: "RM",
  SGD: "S$",
  USD: "US$",
  THB: "฿",
  IDR: "Rp",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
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
