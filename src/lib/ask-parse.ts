// Reads a budgeting question typed in English, Malay or a mix of both
// ("boleh ke aku beli PS5 RM2.4k hujung tahun?") with plain rules: what kind of
// question it is, the price, the date and what's being bought. No AI. Pure, so
// it can be tested without a database.

import { addDays, monthRange, shiftMonth } from "./dates";

export type Intent = "afford" | "free" | "priorities" | "spending" | "goals" | "debts" | "investment" | "other";
export type Lang = "en" | "ms";
export type DebtFilter = "card" | "car" | "house" | "ptptn" | "personal" | "loan";

export type Parsed = {
  intent: Intent;
  /** Price in the base currency. */
  amount: number | null;
  /** "YYYY-MM-DD" it's wanted by, always after today. */
  by: string | null;
  /** What's being bought, a few words. */
  item: string | null;
  /** "YYYY-MM" for spending questions. */
  month: string | null;
  debt: DebtFilter | null;
  lang: Lang;
  /** Filled in from the previous question ("what about by June?"). */
  followUp: boolean;
};

/** What a follow-up can build on. */
export type AskContext = Pick<Parsed, "intent" | "amount" | "by" | "item" | "month" | "debt">;

// Holidays people save towards. Hari Raya and Hari Raya Haji follow the moon, so these are the expected dates.
const HOLIDAYS: { re: RegExp; dates: (year: number) => string | null }[] = [
  {
    re: /\b(raya haji|hari raya haji|aidiladha|aidil adha|eid al.?adha)\b/,
    dates: (y) => ({ 2026: "2026-05-27", 2027: "2027-05-17", 2028: "2028-05-05", 2029: "2029-04-24", 2030: "2030-04-13" })[y] ?? null,
  },
  {
    re: /\b(hari raya|raya|aidilfitri|aidil fitri|lebaran|eid)\b/,
    dates: (y) => ({ 2026: "2026-03-20", 2027: "2027-03-10", 2028: "2028-02-27", 2029: "2029-02-14", 2030: "2030-02-04" })[y] ?? null,
  },
  {
    re: /\b(cny|chinese new year|tahun baru cina|imlek)\b/,
    dates: (y) => ({ 2026: "2026-02-17", 2027: "2027-02-06", 2028: "2028-01-26", 2029: "2029-02-13", 2030: "2030-02-03" })[y] ?? null,
  },
  { re: /\b(christmas|krismas|xmas)\b/, dates: (y) => `${y}-12-25` },
];

// Month names. Some are also ordinary words ("may", "mac" for a MacBook, "dis" for "this"),
// so those only count after a word like "by", "in" or "bulan", or before a year.
const MONTHS: { re: string; month: number; ambiguous?: boolean }[] = [
  { re: "jan(?:uary|uari)?", month: 1 },
  { re: "feb(?:ruary|ruari)?", month: 2 },
  { re: "march", month: 3 },
  { re: "mac|mar", month: 3, ambiguous: true },
  { re: "apr(?:il)?", month: 4 },
  { re: "may|mei", month: 5, ambiguous: true },
  { re: "june?", month: 6 },
  { re: "july?|julai", month: 7 },
  { re: "aug(?:ust)?|ogos", month: 8 },
  { re: "sept?(?:ember)?", month: 9 },
  { re: "oct(?:ober)?|okt(?:ober)?", month: 10 },
  { re: "nov(?:ember)?", month: 11 },
  { re: "dec(?:ember)?|disember", month: 12 },
  { re: "dis", month: 12, ambiguous: true },
];
const BEFORE_MONTH = "(?:by|in|before|until|till|on|this|next|end of|early|mid|late|bulan|sebelum|dalam|pada|hujung|akhir|awal|sampai|hingga|menjelang)\\s+";

const pad = (n: number) => String(n).padStart(2, "0");
const endOf = (month: string) => monthRange(month).end;

// --- amounts ---------------------------------------------------------------

const MS_UNITS: Record<string, number> = {
  satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, lapan: 8, sembilan: 9, sepuluh: 10, sebelas: 11, seratus: 100, seribu: 1000,
};

/** "seribu lima ratus" → 1500, "dua ribu" → 2000, "tiga ratus lima puluh" → 350. */
function malayNumber(text: string): { value: number; index: number; length: number } | null {
  const words = [...text.matchAll(/[a-z]+/g)];
  for (let i = 0; i < words.length; i++) {
    let total = 0;
    let group = 0;
    let small = 0;
    let last = 0;
    let scaled = false;
    let j = i;
    for (; j < words.length; j++) {
      const w = words[j][0];
      if (j > i && words[j].index !== words[j - 1].index + words[j - 1][0].length + 1) break;
      if (w === "seratus") (group += 100), (scaled = true);
      else if (w === "seribu") (total += 1000), (scaled = true);
      else if (w in MS_UNITS) (small += MS_UNITS[w]), (last = MS_UNITS[w]);
      else if (w === "belas" && last) (small += 10), (scaled = true);
      else if (w === "puluh" && last) (small += last * 9), (scaled = true);
      else if (w === "ratus") (group += (small || 1) * 100), (small = 0), (scaled = true);
      else if (w === "ribu") (total += (group + small || 1) * 1000), (group = small = 0), (scaled = true);
      else break;
      if (w !== "belas" && w !== "puluh" && !(w in MS_UNITS)) last = 0;
    }
    if (scaled && j > i) {
      const start = words[i].index;
      const end = words[j - 1].index + words[j - 1][0].length;
      return { value: total + group + small, index: start, length: end - start };
    }
  }
  return null;
}

const num = (s: string) => Number(s.replace(/,/g, ""));
const SCALE = (s: string | undefined) => (s && /^(k|ribu|thousand)$/.test(s) ? 1000 : 1);

/** The price in a question, and where it was found. */
export function findAmount(t: string): { value: number; index: number; length: number } | null {
  // "RM 3,500", "rm3.5k", "RM 2 ribu"
  let m = /\brm\s?(\d[\d,]*(?:\.\d+)?)\s?(k|ribu|thousand)?\b/.exec(t);
  if (m) return { value: num(m[1]) * SCALE(m[2]), index: m.index, length: m[0].length };
  // "2k", "3 ribu", "450 ringgit"
  m = /(?<![\w.,])(\d[\d,]*(?:\.\d+)?)\s?(k|ribu|thousand|ringgit|rm)\b/.exec(t);
  if (m) return { value: num(m[1]) * SCALE(m[2]), index: m.index, length: m[0].length };
  const words = malayNumber(t);
  if (words) return words;
  // A bare number: not a model number ("iPhone 17"), a count of months, a date or a year.
  for (const b of t.matchAll(/(?<![\w.,/-])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?![\w%/-])/g)) {
    const value = num(b[1] + (b[2] ?? ""));
    const after = t.slice(b.index + b[0].length);
    const before = t.slice(0, b.index);
    if (value < 20) continue;
    if (/^\s*(months?|bulan|weeks?|minggu|days?|hari|years?|tahun|hb|haribulan|th|st|nd|rd)\b/.test(after)) continue;
    if (value >= 2020 && value <= 2040 && Number.isInteger(value)) continue;
    if (/\b(\d{1,2})\s*$/.test(before) || new RegExp(`\\b(${MONTHS.map((x) => x.re).join("|")})\\s*$`).test(before)) continue;
    return { value, index: b.index, length: b[0].length };
  }
  return null;
}

// --- dates -----------------------------------------------------------------

/** The date something is wanted by, always after today. */
export function findBy(t: string, today: string): string | null {
  const year = Number(today.slice(0, 4));
  const thisMonth = today.slice(0, 7);
  const after = (d: string | null) => (d && d > today ? d : null);
  let m: RegExpExecArray | null;

  if ((m = /\b(20\d\d)-(\d\d)-(\d\d)\b/.exec(t))) return after(m[0]);
  if ((m = /(?<![\w.,/])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\w.,/])/.exec(t))) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) {
      let y = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : year;
      let date = `${y}-${pad(mo)}-${pad(d)}`;
      if (!m[3] && date <= today) date = `${++y}-${pad(mo)}-${pad(d)}`;
      return after(date);
    }
  }

  for (const h of HOLIDAYS) {
    if (!h.re.test(t)) continue;
    const date = [year, year + 1].map(h.dates).find((d) => d && d > today);
    if (date) return date;
  }

  // Relative phrases. "Next ..." is checked before "this ..." so "hujung bulan depan" is next month.
  if (/\b(next year|tahun depan)\b/.test(t)) return `${year + 1}-12-31`;
  if (/\b(next month|bulan depan|month after)\b/.test(t)) return endOf(shiftMonth(thisMonth, 1));
  if (/\b(next week|minggu depan)\b/.test(t)) return addDays(today, 7);
  if (/\b(tomorrow|esok|besok)\b/.test(t)) return addDays(today, 1);
  if ((m = /\b(?:in|within|dalam|lagi|next|another)\s+(\d{1,2})\s*(months?|bulan|weeks?|minggu)\b/.exec(t)) ||
      (m = /\b(\d{1,2})\s*(months?|bulan|weeks?|minggu)\s+(?:from now|lagi|time)\b/.exec(t))) {
    const n = Number(m[1]);
    if (n > 0) return /^(weeks?|minggu)$/.test(m[2]) ? addDays(today, 7 * n) : after(endOf(shiftMonth(thisMonth, n)));
  }
  if (/\b(in a year|within a year|dalam setahun|setahun lagi)\b/.test(t)) return endOf(shiftMonth(thisMonth, 12));
  if (/\b(end of (the |this )?year|year end|this year|hujung tahun|akhir tahun|tahun ni|tahun ini)\b/.test(t)) return after(`${year}-12-31`);
  if (/\b(this week|minggu ni|minggu ini)\b/.test(t)) return addDays(today, 6);
  if (/\b(this month|end of (the |this )?month|month end|bulan ni|bulan ini|hujung bulan|akhir bulan)\b/.test(t)) return after(endOf(thisMonth));

  // "31 Dec", "by March", "Jun 2027"
  for (const mo of MONTHS) {
    const day = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|hb)?\\s+(?:${mo.re})\\b(?:\\s+(20\\d\\d))?`).exec(t);
    const plain = new RegExp(`${mo.ambiguous ? BEFORE_MONTH : "\\b"}(?:${mo.re})\\b(?:\\s+(20\\d\\d))?`).exec(t);
    const withYear = mo.ambiguous ? new RegExp(`\\b(?:${mo.re})\\s+(20\\d\\d|nanti|ni|ini|depan|ahead|this year)\\b`).exec(t) : null;
    if (day) {
      let y = day[2] ? Number(day[2]) : year;
      let date = `${y}-${pad(mo.month)}-${pad(Number(day[1]))}`;
      if (!day[2] && date <= today) date = `${++y}-${pad(mo.month)}-${pad(Number(day[1]))}`;
      return after(date);
    }
    const hit = plain ?? withYear;
    if (hit) {
      const y = hit[1] && /^\d+$/.test(hit[1]) ? Number(hit[1]) : mo.month < Number(today.slice(5, 7)) ? year + 1 : year;
      return after(endOf(`${y}-${pad(mo.month)}`));
    }
  }
  return null;
}

/** The month a spending question is about: this month unless it says otherwise. */
export function findSpendingMonth(t: string, today: string): string {
  const thisMonth = today.slice(0, 7);
  if (/\b(last month|previous month|bulan lepas|bulan lalu|bulan sudah)\b/.test(t)) return shiftMonth(thisMonth, -1);
  for (const mo of MONTHS) {
    if (mo.ambiguous) continue;
    const m = new RegExp(`\\b(?:${mo.re})\\b(?:\\s+(20\\d\\d))?`).exec(t);
    if (m) {
      const y = m[1] ? Number(m[1]) : mo.month > Number(today.slice(5, 7)) ? Number(today.slice(0, 4)) - 1 : Number(today.slice(0, 4));
      const month = `${y}-${pad(mo.month)}`;
      return month > thisMonth ? thisMonth : month;
    }
  }
  return thisMonth;
}

// --- what kind of question -------------------------------------------------

const RE = {
  investStrong: /\b(invest\w*|labur\w*|pelaburan|asb|asnb|amanah saham|saham|stocks?|crypto\w*|kripto|bitcoin|btc|ethereum|forex|unit trusts?|reits?|etfs?|bursa|robo.?advis\w*)\b/,
  investWeak: /\b(gold|emas|shares|trading)\b/,
  priority:
    /\b(first|dulu|dahulu|priorit\w*|utamakan|keutamaan|spare money|extra money|duit lebih|lebihan duit|bonus|hutang mana|which (one|debt|bill|loan)|mana (satu|satu dulu|patut)|what should i do with|apa (yang )?(patut|perlu) (saya |aku )?(buat|bayar)|save or pay|pay or save|simpan atau bayar|bayar atau simpan|simpan ke bayar|bayar ke simpan|advice|advise|nasihat|cadangan|tips|recommend\w*)\b/,
  buy: /\b(afford\w*|mampu\w*|beli|buy\w*|purchase|get an?|nak (tukar|ganti|pergi)|tukar|ganti|upgrade)\b/,
  saveFor: /\b(save (up )?for|simpan (duit )?untuk|kumpul duit|downpayment|down payment|deposit|cukup (tak|ke)|enough|bercuti|holiday|trip|vacation|travel|melancong)\b/,
  spendWithAmount: /\b(spend|belanja|habiskan)\b/,
  free: /\b(free (money|to spend|cash)|spare cash|how much (money )?(can|could) (i|we) (spend|use)|how much (money )?(do|have) (i|we) (got |have )?(left|got)|money left|left (to spend|this month|until payday)|until payday|before payday|sampai gaji|sebelum gaji|boleh (guna|belanja|pakai)|duit (aku |saya |kami |kita )?(tinggal|ada|lebih) berapa|berapa (lagi )?duit|baki duit|tinggal berapa)\b/,
  spending:
    /\b(spend|money go(es)?|where (did|does|has) (all )?(my |our |the )?money|duit (aku |saya |kami |kita )?(pergi|habis|lari)|ke ?mana (duit|wang)|spent|spending|belanja\w*|perbelanjaan|expenses?|habis (duit|ke mana)|cut (back|down)|where (can|should) i cut|kurangkan|jimat|overspen\w*|so fast finish|cepat habis|budget)\b/,
  goals: /\b(goals?|matlamat|sasaran|emergency fund|dana kecemasan|simpanan kecemasan|kecemasan|on track|savings?|simpanan|tabung|pots?)\b/,
  debts:
    /\b(debts?|hutang|loans?|pinjaman|credit cards?|kad kredit|cc|ptptn|instal+ments?|ansuran|paid off|habis bayar|lunas\w*|owe|berhutang|baki|mortgage)\b/,
  debtNames: /\b(hutang|loans?|pinjaman|credit cards?|kad kredit|ptptn|mortgage)\b/,
  payDebt: /\b(pay|bayar|settle|clear|extra|lebih)\b/,
  followUp: /^(what|how) about\b|^(kalau|macam mana kalau|camne kalau|kalau macam tu|and|or|atau|if|then|habis tu)\b/,
  now: /\b(now|sekarang|right away|terus)\b/,
};

const MS_WORDS = /\b(saya|aku|kami|kita|boleh|tak|ke|ni|nak|beli|duit|berapa|mana|bulan|hutang|simpan|mampu|patut|dulu|apa|macam|tahun|depan|lepas|hujung|cukup|dalam|untuk|dengan|yang|ini|itu|pinjaman|baki|lagi|belanja|habis|sebelum|kalau|tolong|gaji|kecemasan|bagaimana|adakah|perlu|wang|sebulan|cuti|kereta|rumah)\b/g;
const EN_WORDS = /\b(i|my|me|we|our|can|could|should|what|where|how|much|afford|buy|the|a|is|are|do|did|to|for|by|in|of|month|year|money|pay|first|save|loan|debt|spend|when|will|it|this|next|on|track)\b/g;

export function detectLang(t: string): Lang {
  const ms = t.match(MS_WORDS)?.length ?? 0;
  const en = t.match(EN_WORDS)?.length ?? 0;
  return ms > en ? "ms" : "en";
}

function debtFilter(t: string): DebtFilter | null {
  if (/\b(credit cards?|kad kredit|cc)\b/.test(t)) return "card";
  if (/\b(car|kereta|hire purchase|motor\w*)\b/.test(t)) return "car";
  if (/\b(house|housing|home|rumah|mortgage)\b/.test(t)) return "house";
  if (/\b(ptptn|study|pengajian|education)\b/.test(t)) return "ptptn";
  if (/\b(personal|peribadi)\b/.test(t)) return "personal";
  if (/\b(loans?|pinjaman)\b/.test(t)) return "loan";
  return null;
}

const ITEM_STOP =
  /\b(for|untuk|with|dengan|by|in|this|next|before|sebelum|dalam|hujung|akhir|bulan|tahun|now|sekarang|cost\w*|harga|worth|around|about|lebih|kurang|can|could|possible|boleh|tak|ke|ka|or|ok|okay|enough|cukup|is|it|lah|ah|la|kot|eh|this|on|at|if|kalau|by)\b/;

/** What's being bought: a few words after "buy", "beli" and the like. */
function findItem(t: string, original: string, amount: { index: number; length: number } | null): string | null {
  // The price is swapped for a same-length marker so positions still line up with `original`.
  const cleaned = amount ? t.slice(0, amount.index) + "|".padEnd(amount.length, " ") + t.slice(amount.index + amount.length) : t;
  const m =
    /\b(?:afford|buy|buying|purchase|get|beli|tukar|ganti|upgrade|save (?:up )?for|simpan (?:duit )?untuk|spend \S+ on|belanja \S+ untuk)\s+(?:(?:a|an|the|my|our|new|baru|satu|sebuah|se|tak|ke|ka|lah|\|)\s+)*([a-z0-9][a-z0-9&'+-]*(?:\s+[a-z0-9][a-z0-9&'+-]*){0,3})/.exec(
      cleaned,
    ) ?? /\b([a-z]+)\s+trip\b/.exec(cleaned);
  if (!m) return null;
  const words: string[] = [];
  for (const w of m[1].split(/\s+/)) {
    if (ITEM_STOP.test(w) || w === "|") break;
    words.push(w);
  }
  // Keep the person's own capitals ("PS5", "iPhone 17").
  const start = m.index + m[0].lastIndexOf(m[1]);
  const kept = original.slice(start, start + m[1].length).split(/\s+/).slice(0, words.length);
  if (m[0].endsWith("trip") && kept.length) kept.push("trip");
  const item = kept.join(" ").trim();
  if (!item || /^(a|it|this|that|one|something|sesuatu|barang)$/i.test(item)) return null;
  return item.length > 40 ? item.slice(0, 40) : item;
}

/** Reads a question. `prev` is the last question, for follow-ups like "what about by June?". */
export function parseQuestion(input: string, today: string, prev?: AskContext | null): Parsed {
  const original = ` ${input.replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim()} `;
  const t = original.toLowerCase().length === original.length ? original.toLowerCase() : original;
  const amountHit = findAmount(t);
  const amount = amountHit && amountHit.value > 0 ? Math.round(amountHit.value * 100) / 100 : null;
  const by = findBy(t, today);
  const lang = detectLang(t);

  const has = (re: RegExp) => re.test(t);
  let intent: Intent;
  if (has(RE.investStrong) || (has(RE.investWeak) && !(amount && has(RE.buy)))) intent = "investment";
  else if (has(RE.priority) && !(amount && has(RE.buy))) intent = "priorities";
  else if (!amount && has(RE.free) && !has(RE.buy) && !has(RE.debtNames)) intent = "free";
  else if (has(RE.debts) && (!amount || has(RE.payDebt)) && !has(RE.buy)) intent = "debts";
  else if (amount && (has(RE.buy) || has(RE.saveFor) || has(RE.spendWithAmount) || by || !has(RE.spending))) intent = "afford";
  else if (has(RE.buy) || (has(RE.saveFor) && !has(RE.goals))) intent = "afford";
  else if (has(RE.spending)) intent = "spending";
  else if (has(RE.goals)) intent = "goals";
  else intent = "other";

  const parsed: Parsed = {
    intent,
    amount: intent === "afford" ? amount : null,
    by: intent === "afford" ? by : null,
    item: intent === "afford" ? findItem(t, original, amountHit) : null,
    month: intent === "spending" ? findSpendingMonth(t, today) : null,
    debt: intent === "debts" ? debtFilter(t) : null,
    lang,
    followUp: false,
  };

  // Follow-ups reuse the last question: "what about by June?", "kalau RM 2,000?", "last month?"
  if (prev && prev.intent !== "other") {
    const marker = RE.followUp.test(t.trim());
    const bare = intent === "other" || (intent === "afford" && !has(RE.buy) && !has(RE.saveFor));
    if (prev.intent === "afford" && (bare || (marker && intent === "afford")) && (amount || by || has(RE.now))) {
      return {
        ...parsed,
        intent: "afford",
        amount: amount ?? prev.amount,
        by: has(RE.now) && !by ? null : by ?? prev.by,
        item: parsed.item ?? prev.item,
        followUp: true,
      };
    }
    if (prev.intent === "spending" && marker && intent === "other") {
      return { ...parsed, intent: "spending", month: findSpendingMonth(t, today), followUp: true };
    }
    if (prev.intent === "debts" && marker && intent === "other" && debtFilter(t)) {
      return { ...parsed, intent: "debts", debt: debtFilter(t), followUp: true };
    }
  }
  return parsed;
}
