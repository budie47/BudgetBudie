// Turns OCR'd receipt lines into a merchant, date, items and totals.
//
// Rules rather than an AI model: on a small home server the rules are faster
// and, for the structure of a receipt, more reliable. Works on English and
// Bahasa Melayu receipts, including SST, service charge and 5-sen rounding.

import { compareAmounts, subtractAmounts, sumAmounts, toFixed2 } from "./money";

export type OcrLine = { text: string; score?: number };

export type ParsedItem = {
  name: string;
  raw: string;
  qty: number | null;
  amount: string;
  /** OCR wasn't sure, or the line didn't fit the usual pattern. */
  uncertain: boolean;
};

export type ParsedReceipt = {
  merchant: string | null;
  date: string | null;
  currency: string;
  items: ParsedItem[];
  subtotal: string | null;
  tax: string | null;
  /** Tax already included in item prices ("incl. SST"); shown but not added. */
  taxIncluded: boolean;
  serviceCharge: string | null;
  discount: string | null;
  rounding: string | null;
  total: string | null;
  payment: "cash" | "card" | "ewallet" | null;
};

// A money amount at the end of a line, optionally followed by a tax code
// such as "SR", "ZR", "T" or "*".
const TRAILING_AMOUNT =
  /(?:^|\s)(-|\()?\s*(?:RM|MYR)?\s*(-)?(\d{1,3}(?:[,\s]\d{3})*|\d+)[.,](\d{2})\)?\s*(?:[A-Z]{1,2}|\*{1,2})?\s*$/i;
const QTY_LINE = /^\s*(\d+(?:\.\d+)?)\s*(?:x|@|\*|×)\s*(?:RM\s*)?(\d+[.,]\d{2})\s*(?:(?:RM\s*)?(\d+[.,]\d{2}))?\s*$/i;

const KEYWORDS = {
  subtotal: /\b(sub\s*-?\s*total|jumlah\s*kecil|jumlah\s*sebelum)\b/i,
  total:
    /\b(grand\s*total|total\s*(amount|due|payable|sales|rm|myr)?|jumlah(\s*(besar|bayaran|keseluruhan|perlu\s*dibayar|bersih))?|net\s*total|nett\s*total|amount\s*due|amaun)\b/i,
  notTotal: /\b(qty|quantity|item|items|kuantiti|saving|savings|discount|diskaun|sst|gst|tax|cukai|kecil|sub)\b/i,
  tax: /\b(sst|gst|tax|cukai|vat)\b/i,
  taxIncluded: /\b(incl|inclusive|included|termasuk)\b/i,
  service: /(service\s*charge|caj\s*perkhidmatan|svc\.?\s*ch(a)?r?g(e)?|\bs\/c\b|service\s*chg)/i,
  discount: /\b(discount|diskaun|potongan|voucher|promo|rebate|member\s*sav\w*|you\s*saved?|less)\b/i,
  rounding: /\b(round(ing)?(\s*adj(ustment)?)?|pembundaran|bundar(an)?|adj\.?\s*round)\b/i,
  cash: /^\s*(cash|tunai)\b/i,
  change: /\b(change|baki|kembali|balance\s*due)\b/i,
  card: /\b(visa|master\s*card|mastercard|amex|card|kad|debit|credit|kredit|paywave)\b/i,
  ewallet: /\b(tng|touch\s*'?\s*n\s*'?\s*go|grab\s*pay|grabpay|boost|shopee\s*pay|duitnow|e-?wallet|mae|qr\s*pay)\b/i,
  // Lines that carry numbers but are never purchases.
  noise:
    /\b(tel|phone|fax|no\.?\s*tel|gst\s*reg|sst\s*(reg|no)|reg\.?\s*no|invoice|inv\s*no|receipt|resit|bill\s*no|order\s*no|table|meja|pax|cashier|juruwang|counter|kaunter|terminal|tid|mid|approval|auth|ref|trace|batch|points?|mata|tarikh|date|time|masa)\b/i,
};

function amountFromMatch(m: RegExpExecArray): string {
  const negative = m[1] === "-" || m[1] === "(" || m[2] === "-";
  const whole = m[3].replace(/[,\s]/g, "");
  return toFixed2(`${negative ? "-" : ""}${whole}.${m[4]}`);
}

function trailingAmount(text: string): { label: string; amount: string } | null {
  const m = TRAILING_AMOUNT.exec(text);
  if (!m) return null;
  return { label: text.slice(0, m.index).trim(), amount: amountFromMatch(m) };
}

function hasLetters(s: string, min = 2) {
  return (s.match(/[a-z]/gi) ?? []).length >= min;
}

/** "BERAS WANGI 10KG" → "Beras wangi 10kg". Leaves mixed-case names alone. */
export function tidyName(raw: string): string {
  const cleaned = raw
    .replace(/^\s*\d{4,}\s+/, "") // leading barcode / item code
    .replace(/\s{2,}/g, " ")
    .replace(/[*#]+$/g, "")
    .trim();
  if (cleaned !== cleaned.toUpperCase()) return cleaned;
  const lower = cleaned.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, ogo: 8, ogos: 8,
  sep: 9, sept: 9, oct: 10, okt: 10, nov: 11, dec: 12, dis: 12,
};

function validDate(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const check = new Date(`${iso}T00:00:00Z`);
  return check.toISOString().slice(0, 10) === iso ? iso : null;
}

/** Malaysian receipts write dates day first: 26/11/2026, 26-11-26, 26 Nov 2026, 2026-11-26. */
export function findDate(text: string): string | null {
  let m = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/.exec(text);
  if (m) return validDate(+m[3], +m[2], +m[1]);
  m = /\b(\d{1,2})[\s-]*([a-z]{3,4})[a-z]*[\s,-]*(\d{2,4})\b/i.exec(text);
  if (m && MONTHS[m[2].toLowerCase()]) return validDate(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  return null;
}

export function findCurrency(text: string, fallback: string): string {
  if (/\b(RM|MYR)\b/i.test(text)) return "MYR";
  if (/฿|\bTHB\b|บาท/.test(text)) return "THB";
  if (/S\$|\bSGD\b/.test(text)) return "SGD";
  if (/\bRp\.?\s?\d|\bIDR\b/.test(text)) return "IDR";
  if (/₱|\bPHP\b/.test(text)) return "PHP";
  return fallback;
}

function findMerchant(lines: OcrLine[]): string | null {
  for (const line of lines.slice(0, 6)) {
    const text = line.text.replace(/\(\s*[\w-]{5,}\s*\)/g, "").trim(); // company reg. no.
    if (!hasLetters(text, 3)) continue;
    if (/^(no\.?\s*\d|lot\s|jalan|jln|tel|fax|www\.|http|gst|sst|reg)/i.test(text)) continue;
    if (/\b\d{5}\b/.test(text) && /,/.test(text)) continue; // address with postcode
    if (findDate(text)) continue;
    return text.length > 60 ? text.slice(0, 60) : text;
  }
  return null;
}

export function parseReceipt(lines: OcrLine[], fallbackCurrency = "MYR"): ParsedReceipt {
  const all = lines.map((l) => ({ text: l.text.replace(/\s+/g, " ").trim(), score: l.score ?? 1 })).filter((l) => l.text);
  const fullText = all.map((l) => l.text).join("\n");
  const result: ParsedReceipt = {
    merchant: findMerchant(all),
    date: null,
    currency: findCurrency(fullText, fallbackCurrency),
    items: [],
    subtotal: null,
    tax: null,
    taxIncluded: false,
    serviceCharge: null,
    discount: null,
    rounding: null,
    total: null,
    payment: null,
  };

  for (const l of all) {
    const d = findDate(l.text);
    if (d) {
      result.date = d;
      break;
    }
  }

  let pendingName: { text: string; score: number } | null = null;
  let afterTotal = false;
  const discounts: string[] = [];

  for (let i = 0; i < all.length; i++) {
    const { text, score } = all[i];

    // Payment lines (also mark the end of the items).
    if (KEYWORDS.cash.test(text)) {
      result.payment ??= "cash";
      afterTotal = true;
      continue;
    }
    if (KEYWORDS.ewallet.test(text) && trailingAmount(text)) {
      result.payment ??= "ewallet";
      afterTotal = true;
      continue;
    }
    if (KEYWORDS.card.test(text) && trailingAmount(text) && !KEYWORDS.discount.test(text)) {
      result.payment ??= "card";
      afterTotal = true;
      continue;
    }
    if (KEYWORDS.change.test(text)) {
      afterTotal = true;
      continue;
    }

    // "2 x 1.95" or "2 @ 1.95  3.90": quantity details for an item.
    const qty = QTY_LINE.exec(text);
    if (qty && !afterTotal) {
      const count = Number(qty[1]);
      const unit = toFixed2(qty[2].replace(",", "."));
      const lineTotal = qty[3] ? toFixed2(qty[3].replace(",", ".")) : null;
      const expected = lineTotal ?? sumAmounts(Array.from({ length: Math.round(count) }, () => unit));
      if (pendingName) {
        result.items.push({
          name: tidyName(pendingName.text),
          raw: `${pendingName.text} ${text}`,
          qty: count,
          amount: expected,
          uncertain: pendingName.score < 0.85 || score < 0.85,
        });
        pendingName = null;
        continue;
      }
      // Attach to the item before it if the maths matches…
      const prev = result.items[result.items.length - 1];
      if (prev && prev.qty === null && compareAmounts(prev.amount, expected) === 0) {
        prev.qty = count;
        continue;
      }
      // …or to the item that follows (some receipts print the quantity first).
      const next = all[i + 1] ? trailingAmount(all[i + 1].text) : null;
      if (next && hasLetters(next.label) && compareAmounts(next.amount, expected) === 0) {
        result.items.push({
          name: tidyName(next.label),
          raw: `${text} ${all[i + 1].text}`,
          qty: count,
          amount: next.amount,
          uncertain: score < 0.85 || all[i + 1].score < 0.85,
        });
        i++;
        continue;
      }
      continue;
    }

    const found = trailingAmount(text);
    if (!found) {
      // A name on its own line; its price may follow on the next line.
      if (!afterTotal && hasLetters(text, 3) && !KEYWORDS.noise.test(text) && !findDate(text)) {
        pendingName = { text, score };
      }
      continue;
    }
    const { label, amount } = found;

    if (KEYWORDS.rounding.test(label)) {
      result.rounding = amount;
      continue;
    }
    if (KEYWORDS.service.test(label)) {
      result.serviceCharge = amount.replace("-", "");
      continue;
    }
    if (KEYWORDS.subtotal.test(label)) {
      result.subtotal = amount;
      continue;
    }
    // "TOTAL INCL. SST" is the bill, with tax already inside the prices.
    if (KEYWORDS.total.test(label) && KEYWORDS.taxIncluded.test(label)) {
      result.taxIncluded = true;
      result.total ??= amount;
      afterTotal = true;
      continue;
    }
    if (KEYWORDS.tax.test(label) && !KEYWORDS.total.test(label.replace(KEYWORDS.tax, ""))) {
      if (KEYWORDS.taxIncluded.test(label)) result.taxIncluded = true;
      result.tax = amount.replace("-", "");
      continue;
    }
    if (KEYWORDS.discount.test(label)) {
      discounts.push(amount.replace("-", ""));
      continue;
    }
    if (KEYWORDS.total.test(label) && !KEYWORDS.notTotal.test(label)) {
      // The first total is the bill; later ones repeat it (e.g. "Total RM").
      result.total ??= amount;
      afterTotal = true;
      continue;
    }
    if (afterTotal) continue;
    if (KEYWORDS.noise.test(label) || findDate(label)) continue;

    // A bare amount: the price for a name on the line above.
    if (!hasLetters(label)) {
      if (pendingName) {
        result.items.push({
          name: tidyName(pendingName.text),
          raw: `${pendingName.text} ${text}`,
          qty: null,
          amount,
          uncertain: pendingName.score < 0.85 || score < 0.85,
        });
        pendingName = null;
      }
      continue;
    }

    pendingName = null;
    if (compareAmounts(amount, "0") <= 0) {
      // A negative line inside the items is usually an item-level discount.
      if (amount.startsWith("-")) discounts.push(amount.replace("-", ""));
      continue;
    }
    result.items.push({ name: tidyName(label), raw: text, qty: null, amount, uncertain: score < 0.85 });
  }

  if (discounts.length) result.discount = sumAmounts(discounts);
  return result;
}

export type TotalsCheck = {
  itemsTotal: string;
  /** items + tax (unless included) + service charge − discount + rounding */
  computed: string;
  /** What the receipt says, or the computed total when it says nothing. */
  total: string;
  matches: boolean;
  difference: string;
};

export function checkTotals(r: {
  items: { amount: string }[];
  tax: string | null;
  taxIncluded: boolean;
  serviceCharge: string | null;
  discount: string | null;
  rounding: string | null;
  total: string | null;
}): TotalsCheck {
  const itemsTotal = sumAmounts(r.items.map((i) => i.amount));
  const computed = sumAmounts([
    itemsTotal,
    r.taxIncluded ? "0" : (r.tax ?? "0"),
    r.serviceCharge ?? "0",
    `-${(r.discount ?? "0").replace("-", "")}`,
    r.rounding ?? "0",
  ]);
  const total = r.total ?? computed;
  const difference = subtractAmounts(total, computed);
  return { itemsTotal, computed, total, matches: difference === "0.00", difference };
}
