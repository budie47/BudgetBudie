// Turns the engine's figures into replies for the Ask page, in English or
// Malay. Every number comes from the engine; this only words it. Pure, and the
// replies are plain data, so they can be sent to the browser as they are.

import type { Affordability, AdvisorInputs, PriorityStep, Snapshot } from "./advisor-math";
import type { Lang, Parsed } from "./ask-parse";
import { shiftMonth } from "./dates";
import { formatMoney } from "./money";

export type ReplyTone = "good" | "info" | "warn" | "bad";

export type Reply = {
  tone: ReplyTone;
  /** How the question was read, so a wrong reading is easy to spot. */
  understood: string | null;
  title: string;
  lines: string[];
  rows: { label: string; value: string; note?: string; tone?: ReplyTone }[];
  links: { href: string; label: string; primary?: boolean }[];
  /** Follow-up questions to tap. */
  chips: string[];
  /** Set when an outside AI model read the question or worded the answer. */
  ai?: { note: string; plain: { label: string; lines: string[] } | null };
};

const locale = (lang: Lang) => (lang === "ms" ? "ms-MY" : "en-MY");
const utc = (s: string) => new Date(`${s.length === 7 ? `${s}-01` : s}T00:00:00Z`);

export function fmtMonth(month: string, lang: Lang) {
  return new Intl.DateTimeFormat(locale(lang), { month: "long", year: "numeric", timeZone: "UTC" }).format(utc(month));
}
function monthOnly(month: string, lang: Lang) {
  return new Intl.DateTimeFormat(locale(lang), { month: "long", timeZone: "UTC" }).format(utc(month));
}
export function fmtDate(date: string, lang: Lang) {
  return new Intl.DateTimeFormat(locale(lang), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(utc(date));
}
function dayMonth(date: string, lang: Lang) {
  return new Intl.DateTimeFormat(locale(lang), { day: "numeric", month: "short", timeZone: "UTC" }).format(utc(date));
}

/** Estimates are floats; whole ringgit reads better for them. */
const moneyFn = (currency: string) => (n: number | string, whole = false) => {
  const v = typeof n === "string" ? Number(n) : n;
  return formatMoney((whole ? Math.round(v) : Math.round(v * 100) / 100).toFixed(2), currency);
};

const plural = (n: number, en: string, lang: Lang) => (lang === "ms" ? `${n} ${en === "month" ? "bulan" : en === "payday" ? "kali gaji" : en}` : `${n} ${en}${n === 1 ? "" : "s"}`);

export function suggestions(lang: Lang): string[] {
  return lang === "ms"
    ? ["Boleh ke saya beli telefon RM 2,000?", "Berapa duit saya boleh guna?", "Apa patut saya bayar dulu?", "Ke mana duit saya bulan ni?", "Macam mana matlamat simpanan saya?", "Bila hutang saya habis?"]
    : ["Can I afford a RM 2,000 phone?", "How much free money do I have?", "What should I pay first?", "Where did my money go this month?", "Am I on track with my goals?", "When will my loans be paid off?"];
}
/** Says what the AI model did, so it's never hidden. `plain` is the engine's own wording. */
export function aiNote(lang: Lang, provider: string, read: boolean, plain: string[] | null): Reply["ai"] {
  if (!read && !plain) return undefined;
  const ms = lang === "ms";
  const what = ms
    ? read && plain
      ? `Soalan dibaca dan jawapan diolah oleh ${provider}`
      : read
        ? `Soalan dibaca oleh ${provider}`
        : `Jawapan diolah oleh ${provider}`
    : read && plain
      ? `Question read and answer worded by ${provider}`
      : read
        ? `Question read by ${provider}`
        : `Answer worded by ${provider}`;
  return {
    note: ms ? `${what}. Semua angka dikira oleh BudgetBudie.` : `${what}. Every number is worked out by BudgetBudie.`,
    plain: plain ? { label: ms ? "Tunjuk ayat asal" : "Show the plain answer", lines: plain } : null,
  };
}

const PAY_FIRST = (lang: Lang) => (lang === "ms" ? "Apa patut saya bayar dulu?" : "What should I pay first?");
const FREE_MONEY = (lang: Lang) => (lang === "ms" ? "Berapa duit saya boleh guna?" : "How much free money do I have?");

function noData(lang: Lang): Reply {
  return {
    tone: "info",
    understood: null,
    rows: [],
    chips: [],
    title: lang === "ms" ? "Belum cukup maklumat" : "Not enough to go on yet",
    lines: [
      lang === "ms"
        ? "Masukkan pendapatan dan perbelanjaan anda, atau tetapkan gaji dan bil sebagai bil berulang, dan saya boleh mengiranya."
        : "Add your income and spending, or set up your salary and bills as repeating bills, and I can work this out.",
    ],
    links: [{ href: "/recurring", label: lang === "ms" ? "Bil berulang" : "Repeating bills" }],
  };
}

// --- can I afford it -------------------------------------------------------

export function affordReply(o: {
  parsed: Parsed;
  lang: Lang;
  result: Affordability | null;
  snapshot: Snapshot;
  steps: PriorityStep[];
  currency: string;
  canWrite: boolean;
  hideSavings: boolean;
  today: string;
}): Reply {
  const { parsed: p, lang, result: r, snapshot: s, currency } = o;
  const ms = lang === "ms";
  const money = moneyFn(currency);
  const thing = p.item ? p.item.charAt(0).toLocaleUpperCase() + p.item.slice(1) : ms ? "Belian" : "Purchase";

  if (!r || p.amount === null) {
    return {
      tone: "info",
      understood: `${thing}${p.by ? ` · ${ms ? "menjelang" : "by"} ${fmtDate(p.by, lang)}` : ""}`,
      title: ms ? "Berapa harganya?" : "How much is it?",
      lines: [ms ? 'Beritahu saya harganya, contohnya "RM 2,400", dan saya akan semak.' : 'Tell me the price, for example "RM 2,400", and I\'ll check.'],
      rows: [],
      links: [],
      chips: [],
    };
  }

  const understood = `${thing} · ${money(r.price)} · ${r.byDate ? `${ms ? "menjelang" : "by"} ${fmtDate(r.byDate, lang)}` : ms ? "sekarang" : "now"}`;
  if (r.verdict === "no_data") return { ...noData(lang), understood };

  const free = money(Math.max(0, s.free), true);
  const payday = dayMonth(s.payday.next, lang);
  const by = r.byDate ? fmtDate(r.byDate, lang) : "";
  let tone: ReplyTone = "info";
  let title = "";
  const lines: string[] = [];

  switch (r.verdict) {
    case "yes_now":
      tone = "good";
      title = ms ? "Ya, anda boleh beli sekarang" : "Yes, you can buy it now";
      lines.push(
        ms
          ? `Selepas membayar ${money(r.price)}, anda masih ada kira-kira ${money(r.leftAfter ?? 0, true)} selepas bil dan perbelanjaan harian sehingga gaji (${payday}) ditolak.`
          : `After paying ${money(r.price)}, you'd still have about ${money(r.leftAfter ?? 0, true)} once your bills and day-to-day spending until payday (${payday}) are covered.`,
      );
      break;
    case "yes_savings":
      tone = "good";
      title = ms ? "Ya, dengan sedikit simpanan" : "Yes, using some savings";
      lines.push(
        ms
          ? `Kira-kira ${money(r.fromSavings ?? 0, true)} akan diambil daripada simpanan. Simpanan anda masih cukup untuk dana kecemasan sebanyak ${money(s.emergency.fullTarget, true)}.`
          : `About ${money(r.fromSavings ?? 0, true)} would come from savings. Your savings would still cover your emergency fund of ${money(s.emergency.fullTarget, true)}.`,
      );
      break;
    case "save_up":
      title = ms
        ? `Simpan ${money(r.perMonth ?? 0, true)} sebulan selama ${plural(r.months ?? 0, "month", lang)}`
        : `Save ${money(r.perMonth ?? 0, true)} a month for ${plural(r.months ?? 0, "month", lang)}`;
      lines.push(
        ms
          ? `Asingkan ${money(r.perMonth ?? 0, true)} daripada setiap gaji dan anda boleh membelinya pada ${fmtMonth(r.readyMonth!, lang)}. Lebihan anda kira-kira ${free} sebulan.`
          : `Put ${money(r.perMonth ?? 0, true)} aside from each salary and you'll have it in ${fmtMonth(r.readyMonth!, lang)}. You have about ${free} free each month.`,
      );
      break;
    case "save_by_date":
      tone = "good";
      title = ms ? `Ya, menjelang ${by}: simpan ${money(r.perMonth ?? 0, true)} sebulan` : `Yes, by ${by}: save ${money(r.perMonth ?? 0, true)} a month`;
      lines.push(
        ms
          ? `Itu ${plural(r.paydaysLeft ?? 0, "payday", lang)}. Lebihan anda kira-kira ${free} sebulan, jadi ia muat.`
          : `That's ${plural(r.paydaysLeft ?? 0, "payday", lang)}. You have about ${free} free each month, so it fits.`,
      );
      break;
    case "short_by_date":
      tone = "warn";
      title = ms ? `Tidak sempat menjelang ${by} pada kadar sekarang` : `Not by ${by} at your current pace`;
      lines.push(
        r.paydaysLeft === 0
          ? ms
            ? `Gaji anda yang seterusnya (${payday}) jatuh selepas tarikh itu, dan wang harian anda hanya cukup untuk kira-kira ${money(Math.max(0, s.availableNow), true)} daripadanya.`
            : `Your next payday (${payday}) is after that date, and your everyday money only covers about ${money(Math.max(0, s.availableNow), true)} of it.`
          : ms
            ? `Anda perlu ${money(r.perMonth ?? 0, true)} sebulan, tetapi lebihan anda kira-kira ${free} sebulan: kurang ${money(r.extraPerMonth ?? 0, true)} sebulan.`
            : `You'd need ${money(r.perMonth ?? 0, true)} a month, but about ${free} is free each month: ${money(r.extraPerMonth ?? 0, true)} a month short.`,
      );
      if (r.earliest) {
        lines.push(
          ms
            ? `Jika semua lebihan digunakan untuknya, anda boleh membelinya pada ${fmtMonth(r.earliest.readyMonth, lang)} (${plural(r.earliest.months, "month", lang)}).`
            : `Putting all your free money towards it, you could buy it in ${fmtMonth(r.earliest.readyMonth, lang)} (${plural(r.earliest.months, "month", lang)}).`,
        );
      }
      break;
    case "not_realistic":
      tone = "bad";
      title = ms ? "Belum realistik buat masa ini" : "Not realistic right now";
      lines.push(
        s.free <= 0
          ? ms
            ? `Perbelanjaan biasa, ansuran pinjaman dan simpanan tetap anda menggunakan semua pendapatan (baki ${money(s.free, true)} sebulan), jadi belum ada lebihan untuk disimpan.`
            : `Your typical spending, loan instalments and regular saving use all of your income (${money(s.free, true)} a month left), so there's nothing to save from yet.`
          : ms
            ? `Dengan kira-kira ${free} sebulan, ia akan mengambil masa ${plural(r.earliest?.months ?? 0, "month", lang)}, lebih dua tahun.`
            : `At about ${free} a month it would take ${plural(r.earliest?.months ?? 0, "month", lang)}, over two years.`,
      );
      break;
  }

  if (r.savingsOption && !o.hideSavings) {
    lines.push(
      ms
        ? `Anda boleh bayar ${money(r.savingsOption.fromSavings, true)} daripada simpanan, tetapi bakinya ${money(r.savingsOption.savingsAfter, true)} akan kurang daripada sasaran dana kecemasan ${money(r.savingsOption.emergencyTarget, true)}.`
        : `You could pay ${money(r.savingsOption.fromSavings, true)} from savings, but that would leave ${money(r.savingsOption.savingsAfter, true)}, below your emergency fund target of ${money(r.savingsOption.emergencyTarget, true)}.`,
    );
  }

  const rows: Reply["rows"] = r.cuts.map((c) => ({
    label: c.name,
    value: `− ${money(c.cut, true)}`,
    note: ms ? `kira-kira ${money(c.monthly, true)} sebulan` : `about ${money(c.monthly, true)} a month`,
  }));
  if (r.withCuts) {
    lines.push(
      r.withCuts.reachesDate
        ? ms
          ? `Dengan potongan di bawah, anda akan sempat menjelang ${by}.`
          : `With the cuts below you'd make it by ${by}.`
        : r.withCuts.months && r.withCuts.months <= 24
          ? ms
            ? `Dengan potongan di bawah: kira-kira ${plural(r.withCuts.months, "month", lang)} (${fmtMonth(r.withCuts.readyMonth!, lang)}).`
            : `With the cuts below: about ${plural(r.withCuts.months, "month", lang)} (${fmtMonth(r.withCuts.readyMonth!, lang)}).`
          : ms
            ? "Potongan di bawah sahaja tidak mencukupi."
            : "The cuts below alone wouldn't be enough.",
    );
  }

  const overdue = o.steps.some((x) => x.key === "overdue" && x.status === "todo");
  const cards = o.steps.some((x) => x.key === "cards" && x.status === "todo");
  const fundGap = o.steps.some((x) => x.key === "starter_fund" && x.status === "todo");
  const warnings = [
    overdue ? (ms ? "ada bayaran tertunggak" : "you have overdue payments") : null,
    fundGap ? (ms ? "dana kecemasan anda kurang daripada sebulan keperluan asas" : "your emergency fund is below one month of essentials") : null,
    cards ? (ms ? "kad kredit anda masih ada baki" : "your credit cards have balances") : null,
  ].filter(Boolean);
  if (warnings.length) lines.push(ms ? `Sebelum membeli: ${warnings.join(", ")}. Itu perlu diutamakan.` : `Before buying: ${warnings.join(", ")}. Those come first.`);
  if (cards) lines.push(ms ? "Jangan guna kad kredit yang masih ada baki untuk ini." : "Don't put this on a credit card that already has a balance.");

  const links: Reply["links"] = [];
  const saving = ["save_up", "save_by_date", "short_by_date"].includes(r.verdict);
  if (saving && o.canWrite) {
    const goalDate = r.byDate ?? (r.readyMonth ? `${r.readyMonth}-28` : r.earliest ? `${r.earliest.readyMonth}-28` : "");
    links.push({
      href: `/goals/new?${new URLSearchParams({ name: p.item ? thing : ms ? "Simpan untuk belian" : "Saving up", target: r.price.toFixed(2), ...(goalDate ? { date: goalDate } : {}) })}`,
      label: ms ? "Jadikan tabung" : "Save for this in a pot",
      primary: true,
    });
  }
  links.push({
    href: `/afford?${new URLSearchParams({ ...(p.item ? { what: thing } : {}), price: r.price.toFixed(2), ...(r.byDate ? { by: r.byDate } : {}) })}`,
    label: ms ? "Butiran penuh" : "Full details",
  });

  const later = shiftMonth(o.today.slice(0, 7), r.byDate ? 6 : 3);
  const chips = [
    r.verdict !== "yes_now" ? (ms ? `Kalau bulan ${monthOnly(later, lang)}?` : `What about by ${monthOnly(later, lang)}?`) : null,
    warnings.length ? PAY_FIRST(lang) : null,
  ].filter((c): c is string => !!c);

  return { tone, understood, title, lines, rows, links, chips };
}

// --- free to spend ---------------------------------------------------------

export function freeReply(o: { lang: Lang; snapshot: Snapshot; inputs: AdvisorInputs; currency: string }): Reply {
  const { lang, snapshot: s, currency } = o;
  const ms = lang === "ms";
  if (s.basis === "none") return noData(lang);
  const money = moneyFn(currency);
  const payday = dayMonth(s.payday.next, lang);
  const lines = [
    ms
      ? `Anda ada ${money(s.everyday)} dalam bank, tunai dan e-dompet. ${money(s.dueBeforePayday)} perlu dibayar sebelum gaji (${payday}, ${s.daysToPayday} hari lagi) dan perbelanjaan harian sehingga itu kira-kira ${money(s.livingToPayday, true)}.`
      : `You have ${money(s.everyday)} in bank, cash and e-wallets. ${money(s.dueBeforePayday)} is due before payday (${payday}, in ${s.daysToPayday} day${s.daysToPayday === 1 ? "" : "s"}) and day-to-day spending until then is about ${money(s.livingToPayday, true)}.`,
    ms
      ? `Dalam bulan biasa, kira-kira ${money(s.free, true)} berbaki selepas perbelanjaan, ansuran pinjaman dan simpanan tetap.`
      : `In a typical month about ${money(s.free, true)} is left after spending, loan instalments and regular saving.`,
  ];
  if (s.basis === "bills") {
    lines.push(ms ? "Perbelanjaan harian belum dikira kerana entri masih sedikit, jadi anggaran ini mungkin terlalu tinggi." : "Day-to-day spending isn't counted yet because there are few entries, so treat this as optimistic.");
  }
  return {
    tone: s.availableNow > 0 ? "good" : "warn",
    understood: null,
    title:
      s.availableNow > 0
        ? ms
          ? `Kira-kira ${money(s.availableNow, true)} boleh dibelanjakan sehingga gaji`
          : `About ${money(s.availableNow, true)} free to spend until payday`
        : ms
          ? "Tiada lebihan sehingga gaji"
          : "Nothing spare until payday",
    lines,
    rows: o.inputs.dueBeforePayday.slice(0, 6).map((d) => ({ label: d.name, value: money(d.amount), note: dayMonth(d.date, lang) })),
    links: [{ href: "/afford", label: ms ? "Bagaimana ia dikira" : "How it's worked out" }],
    chips: [PAY_FIRST(lang), ms ? "Ke mana duit saya bulan ni?" : "Where did my money go this month?"],
  };
}

// --- priorities ------------------------------------------------------------

export function stepTitle(step: PriorityStep, s: Snapshot, lang: Lang): string {
  const ms = lang === "ms";
  switch (step.key) {
    case "overdue":
      return ms ? "Bayar yang tertunggak" : "Pay what's overdue";
    case "starter_fund":
      return ms ? "Dana kecemasan permulaan: sebulan keperluan asas" : "Starter emergency fund: one month of essentials";
    case "cards":
      return ms ? "Langsaikan baki kad kredit" : "Clear credit card balances";
    case "full_fund":
      return ms ? `Dana kecemasan penuh: ${s.emergency.months} bulan keperluan asas` : `Full emergency fund: ${s.emergency.months} months of essentials`;
    case "goals":
      return ms ? "Kejar matlamat yang ketinggalan" : "Catch up on goals behind schedule";
    case "rest":
      return ms ? "Bayaran pinjaman tambahan, matlamat baharu dan keinginan" : "Extra loan payments, new goals and the things you want";
  }
}

function stepNote(step: PriorityStep, s: Snapshot, lang: Lang, money: ReturnType<typeof moneyFn>): string {
  const ms = lang === "ms";
  switch (step.key) {
    case "overdue":
      return step.status === "done" ? (ms ? "Tiada yang tertunggak." : "Nothing overdue.") : ms ? `${money(step.amount ?? 0)} tertunggak.` : `${money(step.amount ?? 0)} overdue.`;
    case "starter_fund":
    case "full_fund":
      if (step.status === "unknown") {
        if (!step.target) return ms ? "Belum cukup entri untuk mengiranya." : "Not enough entries yet to size it.";
        return ms
          ? `Sasaran ${money(step.target, true)}. Tandakan satu matlamat sebagai dana kecemasan untuk menjejakinya.`
          : `Target ${money(step.target, true)}. Mark a pot as your emergency fund to track it.`;
      }
      return step.status === "done"
        ? ms
          ? `${money(s.emergency.saved ?? 0, true)} disimpan, sasaran ${money(step.target ?? 0, true)}.`
          : `${money(s.emergency.saved ?? 0, true)} saved, target ${money(step.target ?? 0, true)}.`
        : ms
          ? `Lagi ${money(step.amount ?? 0, true)}: ${money(s.emergency.saved ?? 0, true)} daripada ${money(step.target ?? 0, true)} disimpan.`
          : `${money(step.amount ?? 0, true)} to go: ${money(s.emergency.saved ?? 0, true)} of ${money(step.target ?? 0, true)} saved.`;
    case "cards":
      return step.status === "done"
        ? ms
          ? "Tiada baki kad kredit."
          : "No card balances."
        : ms
          ? `${money(step.amount ?? 0)} terhutang. Bayar lebih daripada minimum, faedah tertinggi dahulu.`
          : `${money(step.amount ?? 0)} owed. Pay above the minimum, highest interest first.`;
    case "goals":
      return step.status === "done"
        ? ms
          ? "Semua matlamat di landasan."
          : "All goals are on track."
        : step.items.map((i) => `${i.name} (${money(i.amount, true)}${ms ? " sebulan" : " a month"})`).join(", ");
    case "rest":
      return ms ? "Selepas langkah di atas selesai, lebihan wang boleh ke sini." : "Once the steps above are done, spare money can go here.";
  }
}

export function prioritiesReply(o: { lang: Lang; snapshot: Snapshot; steps: PriorityStep[]; currency: string; canWrite: boolean }): Reply {
  const { lang, snapshot: s, steps } = o;
  const ms = lang === "ms";
  if (s.basis === "none") return noData(lang);
  const money = moneyFn(o.currency);
  const current = steps.find((x) => x.status !== "done");
  const statusText = (x: PriorityStep) =>
    x.status === "done" ? (ms ? "Selesai" : "Done") : x.status === "unknown" ? (ms ? "Perlu maklumat" : "Needs info") : x === current ? (ms ? "Sekarang" : "Now") : "";
  const lines = current
    ? [ms ? `Fokus sekarang: ${stepTitle(current, s, lang).toLowerCase()}. ${stepNote(current, s, lang, money)}` : `Focus now: ${stepTitle(current, s, lang).toLowerCase()}. ${stepNote(current, s, lang, money)}`]
    : [];
  if (current?.key === "cards" && current.items.length) {
    lines.push(
      (ms ? "Mengikut susunan: " : "In this order: ") +
        current.items.map((i) => `${i.name} ${formatMoney((Math.round(i.amount * 100) / 100).toFixed(2), i.currency ?? o.currency)}${i.note ? ` (${i.note})` : ""}`).join(", ") +
        ".",
    );
  }
  const links: Reply["links"] = [{ href: "/afford#priorities", label: ms ? "Semua langkah" : "All steps" }];
  if (o.canWrite && steps.some((x) => (x.key === "starter_fund" || x.key === "full_fund") && x.status === "unknown" && x.target)) {
    links.unshift({
      href: `/goals/new?${new URLSearchParams({ name: ms ? "Dana kecemasan" : "Emergency fund", target: Math.round(s.emergency.fullTarget).toFixed(2), emergency: "1" })}`,
      label: ms ? "Buat tabung dana kecemasan" : "Set up an emergency fund pot",
      primary: true,
    });
  }
  return {
    tone: current?.key === "overdue" ? "warn" : "info",
    understood: null,
    title: ms ? "Susunan untuk lebihan wang" : "Where spare money should go",
    lines,
    rows: steps.map((x, i) => ({
      label: `${i + 1}. ${stepTitle(x, s, lang)}`,
      value: statusText(x),
      note: x.status === "done" ? undefined : stepNote(x, s, lang, money),
      tone: x.status === "done" ? "good" : x === current ? "warn" : undefined,
    })),
    links,
    chips: [FREE_MONEY(lang)],
  };
}

// --- spending --------------------------------------------------------------

export type SpendingCategory = { name: string; total: string; average: string };

export function spendingReply(o: {
  lang: Lang;
  month: string;
  today: string;
  spent: string;
  income: string;
  categories: SpendingCategory[];
  currency: string;
}): Reply {
  const { lang, month } = o;
  const ms = lang === "ms";
  const money = moneyFn(o.currency);
  const current = month === o.today.slice(0, 7);
  const name = fmtMonth(month, lang);
  const links = [
    { href: `/reports?month=${month}`, label: ms ? "Laporan bulan ini" : "Month report" },
    { href: `/activity?month=${month}`, label: ms ? "Semua entri" : "All entries" },
  ];
  const chips = [current ? (ms ? "Kalau bulan lepas?" : "What about last month?") : ms ? "Kalau bulan ni?" : "What about this month?"];
  if (Number(o.spent) <= 0) {
    return {
      tone: "info",
      understood: name,
      title: ms ? `Tiada perbelanjaan direkodkan untuk ${name}` : `No spending recorded for ${name}`,
      lines: [],
      rows: [],
      links,
      chips,
    };
  }
  const typical = o.categories.reduce((a, c) => a + Number(c.average), 0);
  const lines: string[] = [];
  if (typical > 0) lines.push(ms ? `Purata tiga bulan sebelumnya kira-kira ${money(typical, true)} sebulan.` : `The three months before averaged about ${money(typical, true)} a month.`);
  const high = o.categories.filter((c) => Number(c.average) > 0 && Number(c.total) > Number(c.average) * 1.2 && Number(c.total) - Number(c.average) >= 50);
  if (high.length) {
    const list = high
      .slice(0, 3)
      .map((c) => `${c.name} (${money(c.total, true)}${ms ? ", biasanya" : ", usually"} ${money(c.average, true)})`)
      .join(", ");
    lines.push(ms ? `Lebih tinggi daripada biasa: ${list}.` : `Higher than usual: ${list}.`);
  }
  if (Number(o.income) > 0) lines.push(ms ? `Pendapatan bulan itu: ${money(o.income)}.` : `Income that month: ${money(o.income)}.`);
  if (current && Number(o.today.slice(8, 10)) <= 10) lines.push(ms ? "Bulan baru bermula, jadi jumlah ini akan bertambah." : "It's early in the month, so this will grow.");
  return {
    tone: high.length ? "warn" : "info",
    understood: name,
    title: ms ? `${money(o.spent)} dibelanjakan${current ? " setakat ini" : ""}` : `${money(o.spent)} spent${current ? " so far" : ""}`,
    lines,
    rows: o.categories.slice(0, 6).map((c) => ({
      label: c.name,
      value: money(c.total),
      note: Number(c.average) > 0 ? `${ms ? "biasanya" : "usually"} ${money(c.average, true)}` : undefined,
      tone: high.includes(c) ? "warn" : undefined,
    })),
    links,
    chips,
  };
}

// --- goals -----------------------------------------------------------------

export type GoalLine = {
  name: string;
  currency: string;
  saved: string;
  /** Null when the pot has no target. */
  target: string | null;
  percent: number | null;
  status: "done" | "on_track" | "behind" | "no_date" | "no_target";
  neededPerMonth: number | null;
  targetDate: string | null;
  isEmergencyFund: boolean;
  /** The credit card the pot pays, if any. */
  cardName?: string | null;
};

export function goalsReply(o: { lang: Lang; goals: GoalLine[]; essentials: number; emergencyMonths: number; currency: string; canWrite: boolean }): Reply {
  const { lang, goals } = o;
  const ms = lang === "ms";
  const money = moneyFn(o.currency);
  if (!goals.length) {
    return {
      tone: "info",
      understood: null,
      title: ms ? "Anda belum ada tabung" : "You don't have any pots yet",
      lines: [ms ? "Tabung membantu anda menyimpan untuk sesuatu, termasuk dana kecemasan." : "A pot helps you set money aside for something, including an emergency fund."],
      rows: [],
      links: o.canWrite ? [{ href: "/goals/new", label: ms ? "Buat tabung" : "Add a pot", primary: true }] : [],
      chips: [PAY_FIRST(lang)],
    };
  }
  const dated = goals.filter((g) => g.status !== "no_date" && g.status !== "no_target");
  const ok = dated.filter((g) => g.status === "on_track" || g.status === "done").length;
  const behind = dated.length - ok;
  const lines: string[] = [];
  const ef = goals.find((g) => g.isEmergencyFund);
  if (ef && o.essentials > 0 && ef.currency === o.currency) {
    const months = Math.floor((Number(ef.saved) / o.essentials) * 10) / 10;
    lines.push(
      ms
        ? `Dana kecemasan anda menampung kira-kira ${months} bulan keperluan asas (sasaran ${o.emergencyMonths} bulan).`
        : `Your emergency fund covers about ${months} month${months === 1 ? "" : "s"} of essentials (target ${o.emergencyMonths}).`,
    );
  }
  const note = (g: GoalLine) => {
    const m = (n: number) => formatMoney(n.toFixed(2), g.currency);
    switch (g.status) {
      case "done":
        return ms ? "Tercapai" : "Reached";
      case "on_track":
        return ms ? `Di landasan · ${m(g.neededPerMonth ?? 0)} sebulan hingga ${fmtDate(g.targetDate!, lang)}` : `On track · ${m(g.neededPerMonth ?? 0)} a month to ${fmtDate(g.targetDate!, lang)}`;
      case "behind":
        return ms ? `Ketinggalan · perlu ${m(g.neededPerMonth ?? 0)} sebulan hingga ${fmtDate(g.targetDate!, lang)}` : `Behind · needs ${m(g.neededPerMonth ?? 0)} a month to ${fmtDate(g.targetDate!, lang)}`;
      case "no_date":
        return ms ? `${g.percent}% disimpan, tiada tarikh sasaran` : `${g.percent}% saved, no target date`;
      case "no_target":
        if (g.cardName) return ms ? `Untuk bayar ${g.cardName}` : `For paying ${g.cardName}`;
        return ms ? "Tiada sasaran" : "No target";
    }
  };
  return {
    tone: behind ? "warn" : "good",
    understood: null,
    title: dated.length
      ? ms
        ? `${ok} daripada ${dated.length} matlamat di landasan`
        : `${ok} of ${dated.length} goal${dated.length === 1 ? "" : "s"} on track`
      : ms
        ? `${goals.length} tabung, tiada tarikh sasaran`
        : `${goals.length} pot${goals.length === 1 ? "" : "s"}, none with a target date`,
    lines,
    rows: goals.map((g) => ({
      label: g.isEmergencyFund ? `${g.name} · ${ms ? "dana kecemasan" : "emergency fund"}` : g.name,
      value: g.target === null ? formatMoney(g.saved, g.currency) : `${formatMoney(g.saved, g.currency)} / ${formatMoney(g.target, g.currency)}`,
      note: note(g),
      tone: g.status === "behind" ? "warn" : g.status === "done" ? "good" : undefined,
    })),
    links: [{ href: "/goals", label: ms ? "Tabung" : "Pots" }],
    chips: [PAY_FIRST(lang)],
  };
}

// --- debts -----------------------------------------------------------------

export type DebtLine = {
  name: string;
  kind: "card" | "car" | "house" | "ptptn" | "personal" | "loan";
  currency: string;
  owed: string;
  paymentsLeft: number | null;
  payoffMonth: string | null;
  neverPaidOff: boolean;
  /** This month's payment. */
  paid: boolean | null;
  dueDate: string | null;
  interestRate: string | null;
};

const KIND_LABEL: Record<DebtLine["kind"], { en: string; ms: string }> = {
  card: { en: "credit card", ms: "kad kredit" },
  car: { en: "car loan", ms: "pinjaman kereta" },
  house: { en: "housing loan", ms: "pinjaman rumah" },
  ptptn: { en: "PTPTN loan", ms: "pinjaman PTPTN" },
  personal: { en: "personal loan", ms: "pinjaman peribadi" },
  loan: { en: "loan", ms: "pinjaman" },
};

export function debtsReply(o: { lang: Lang; debts: DebtLine[]; filter: Parsed["debt"]; currency: string }): Reply {
  const { lang } = o;
  const ms = lang === "ms";
  const all = o.debts.filter((d) => Number(d.owed) > 0);
  const base = { understood: null, links: [{ href: "/debts", label: ms ? "Hutang" : "Debts" }], chips: [PAY_FIRST(lang)] };
  if (!all.length) {
    return { ...base, tone: "good", title: ms ? "Tiada hutang. Bagus!" : "No debts. Nice.", lines: [], rows: [] };
  }
  const matches = o.filter
    ? all.filter((d) => (o.filter === "loan" ? d.kind !== "card" : d.kind === o.filter || (o.filter === "car" && d.kind === "loan" && /car|kereta|motor/i.test(d.name))))
    : all;
  const lines: string[] = [];
  let shown = matches;
  if (o.filter && !matches.length) {
    lines.push(ms ? `Saya tidak jumpa ${KIND_LABEL[o.filter].ms} dalam hutang anda, jadi ini semuanya.` : `I couldn't find a ${KIND_LABEL[o.filter].en} in your debts, so here they all are.`);
    shown = all;
  }
  const money = (d: DebtLine, v: string) => formatMoney(v, d.currency);
  const payoff = (d: DebtLine) =>
    d.neverPaidOff
      ? ms
        ? "bayaran tidak menampung faedah"
        : "payment doesn't cover the interest"
      : d.payoffMonth
        ? ms
          ? `habis sekitar ${fmtMonth(d.payoffMonth, lang)}${d.paymentsLeft ? `, ${d.paymentsLeft} bayaran lagi` : ""}`
          : `paid off around ${fmtMonth(d.payoffMonth, lang)}${d.paymentsLeft ? `, ${d.paymentsLeft} payments left` : ""}`
        : ms
          ? "tarikh habis tidak dapat dianggar"
          : "no payoff estimate yet";
  const thisMonth = (d: DebtLine) =>
    d.paid === null
      ? null
      : d.paid
        ? ms
          ? "Bulan ini: sudah dibayar."
          : "This month: paid."
        : ms
          ? `Bulan ini: belum dibayar${d.dueDate ? `, tarikh akhir ${dayMonth(d.dueDate, lang)}` : ""}.`
          : `This month: not paid yet${d.dueDate ? `, due ${dayMonth(d.dueDate, lang)}` : ""}.`;

  if (shown.length === 1) {
    const d = shown[0];
    lines.push(`${payoff(d).charAt(0).toUpperCase()}${payoff(d).slice(1)}.`);
    const tm = thisMonth(d);
    if (tm) lines.push(tm);
    if (d.neverPaidOff) lines.push(ms ? "Pada kadar ini ia tidak akan habis dibayar. Cuba bayar lebih setiap bulan." : "At this rate it never gets paid off. Try paying more each month.");
    if (!d.interestRate) lines.push(ms ? "Masukkan kadar faedahnya untuk nasihat yang lebih tepat." : "Add its interest rate for better advice.");
    return {
      ...base,
      tone: d.paid === false || d.neverPaidOff ? "warn" : "info",
      title: ms ? `${d.name}: baki ${money(d, d.owed)}` : `${d.name}: ${money(d, d.owed)} left`,
      lines,
      rows: [],
    };
  }

  const inBase = shown.filter((d) => d.currency === o.currency);
  const total = inBase.reduce((a, d) => a + Number(d.owed), 0);
  const unpaid = shown.filter((d) => d.paid === false);
  if (unpaid.length) lines.push(ms ? `Belum dibayar bulan ini: ${unpaid.map((d) => d.name).join(", ")}.` : `Not paid yet this month: ${unpaid.map((d) => d.name).join(", ")}.`);
  return {
    ...base,
    tone: unpaid.length ? "warn" : "info",
    title: ms ? `Jumlah hutang ${formatMoney(total.toFixed(2), o.currency)}` : `${formatMoney(total.toFixed(2), o.currency)} owed in total`,
    lines,
    rows: shown.map((d) => ({
      label: d.name,
      value: money(d, d.owed),
      note: payoff(d),
      tone: d.paid === false || d.neverPaidOff ? "warn" : undefined,
    })),
  };
}

// --- out of scope ----------------------------------------------------------

export function investmentReply(lang: Lang): Reply {
  const ms = lang === "ms";
  return {
    tone: "info",
    understood: null,
    title: ms ? "Saya hanya boleh membantu tentang bajet, simpanan dan hutang" : "I can only help with budgeting, saving and debt",
    lines: [
      ms
        ? "Untuk pelaburan seperti ASB, saham, emas atau kripto, sila dapatkan nasihat penasihat kewangan berlesen. Saya boleh semak berapa lebihan anda setiap bulan dan apa yang patut diutamakan."
        : "For investments like ASB, stocks, gold or crypto, please talk to a licensed financial adviser. I can check how much you have spare each month and what should come first.",
    ],
    rows: [],
    links: [],
    chips: [FREE_MONEY(lang), PAY_FIRST(lang)],
  };
}

export function helpReply(lang: Lang): Reply {
  const ms = lang === "ms";
  return {
    tone: "info",
    understood: null,
    title: ms ? "Ini yang saya boleh bantu" : "Here's what I can help with",
    lines: ms
      ? [
          "Boleh ke saya beli sesuatu, dan bila.",
          "Berapa yang boleh dibelanjakan sehingga gaji.",
          "Apa yang patut dibayar atau disimpan dahulu.",
          "Ke mana duit anda pergi bulan ini.",
          "Perkembangan matlamat simpanan dan hutang.",
        ]
      : [
          "Whether you can afford something, and by when.",
          "How much is free to spend until payday.",
          "What to pay or save first.",
          "Where your money went this month.",
          "How your goals and debts are doing.",
        ],
    rows: [],
    links: [],
    chips: suggestions(lang),
  };
}
