import { describe, expect, it } from "vitest";
import { checkAffordability, priorities, summarise, type AdvisorInputs } from "./advisor-math";
import { parseQuestion } from "./ask-parse";
import { affordReply, debtsReply, fmtMonth, goalsReply, investmentReply, prioritiesReply, spendingReply, suggestions, type DebtLine } from "./ask-words";

const TODAY = "2026-12-09";

function inputs(over: Partial<AdvisorInputs> = {}): AdvisorInputs {
  return {
    today: TODAY,
    payday: { day: 28, next: "2026-12-28", source: "salary" },
    emergencyMonths: 3,
    history: [
      { month: "2026-09", income: 7000, spending: 4500, essentialVariable: 1000, byCategory: { dining: 600, shopping: 400 } },
      { month: "2026-10", income: 7000, spending: 4500, essentialVariable: 1000, byCategory: { dining: 600, shopping: 400 } },
      { month: "2026-11", income: 7000, spending: 4500, essentialVariable: 1000, byCategory: { dining: 600, shopping: 400 } },
    ],
    observed: { days: 0, income: 0, variable: 0, essentialVariable: 0, byCategory: {} },
    bills: { income: 7000, fixed: 2000, fixedEssential: 2000, yearly: 0, saving: 0, fixedByCategory: {} },
    debts: [],
    everyday: 3000,
    savings: null,
    dueBeforePayday: [],
    emergencyFund: { saved: 20000, name: "Emergency fund" },
    goalsBehind: [],
    overdueBills: [],
    categories: [
      { id: "dining", name: "Dining out", essential: false },
      { id: "shopping", name: "Shopping", essential: false },
    ],
    ...over,
  } as AdvisorInputs;
}

function reply(question: string, over: Partial<AdvisorInputs> = {}, lang?: "en" | "ms") {
  const p = parseQuestion(question, TODAY);
  const inp = inputs(over);
  const s = summarise(inp);
  const steps = priorities(s, inp);
  return affordReply({
    parsed: p,
    lang: lang ?? p.lang,
    result: p.amount !== null ? checkAffordability(s, p.amount, p.by) : null,
    snapshot: s,
    steps,
    currency: "MYR",
    canWrite: true,
    hideSavings: false,
    today: TODAY,
  });
}

describe("affordReply", () => {
  it("asks for the price when there isn't one", () => {
    const r = reply("boleh ke aku beli PS5 hujung tahun?");
    expect(r.title).toBe("Berapa harganya?");
    expect(r.understood).toContain("PS5");
  });

  it("says yes in English", () => {
    const r = reply("Can I afford a RM 200 dinner?");
    expect(r.tone).toBe("good");
    expect(r.title).toBe("Yes, you can buy it now");
    expect(r.understood).toBe("Dinner · RM 200.00 · now");
  });

  it("works out a saving plan in Malay, with a goal link and a follow-up chip", () => {
    const r = reply("Boleh ke saya beli motor RM 7,500 sebelum Raya?");
    expect(r.title).toMatch(/^Ya, menjelang 10 Mac 2027: simpan RM [\d,]+\.00 sebulan$/);
    expect(r.links[0]).toMatchObject({ label: "Jadikan tabung", primary: true });
    expect(r.links[0].href).toContain("target=7500.00");
    expect(r.links[0].href).toContain("date=2027-03-10");
    expect(r.chips[0]).toMatch(/^Kalau bulan \w+\?$/);
    // The chip is itself a question the reader understands as a follow-up.
    const follow = parseQuestion(r.chips[0], TODAY, { intent: "afford", amount: 7500, by: "2027-03-10", item: "motor", month: null, debt: null });
    expect(follow).toMatchObject({ intent: "afford", amount: 7500, followUp: true });
  });

  it("can be forced into English", () => {
    expect(reply("Boleh ke saya beli motor RM 7,500 sebelum Raya?", {}, "en").title).toMatch(/^Yes, by 10 March 2027/);
  });

  it("warns about card balances before buying", () => {
    const r = reply("can I buy a RM 5,000 sofa?", {
      debts: [{ id: "c", name: "Visa", type: "credit_card", owed: 1500, payment: 75, interestRate: 15, overdue: 0 }],
    });
    expect(r.lines.some((l) => l.startsWith("Before buying:") && l.includes("credit cards have balances"))).toBe(true);
  });
});

describe("other replies", () => {
  it("lists priorities in Malay", () => {
    const inp = inputs({ emergencyFund: { saved: 1000, name: "Dana" } as AdvisorInputs["emergencyFund"] });
    const s = summarise(inp);
    const r = prioritiesReply({ lang: "ms", snapshot: s, steps: priorities(s, inp), currency: "MYR", canWrite: true });
    expect(r.title).toBe("Susunan untuk lebihan wang");
    expect(r.rows[0].label).toBe("1. Bayar yang tertunggak");
    expect(r.rows.find((x) => x.value === "Sekarang")?.label).toContain("Dana kecemasan permulaan");
  });

  it("points out categories above usual", () => {
    const r = spendingReply({
      lang: "en",
      month: "2026-11",
      today: TODAY,
      spent: "3120.40",
      income: "7000.00",
      categories: [
        { name: "Food & drinks", total: "980.00", average: "700.00" },
        { name: "Petrol & toll", total: "420.00", average: "410.00" },
      ],
      currency: "MYR",
    });
    expect(r.title).toBe("RM 3,120.40 spent");
    expect(r.lines).toContain("Higher than usual: Food & drinks (RM 980.00, usually RM 700.00).");
    expect(r.rows[0].tone).toBe("warn");
    expect(r.rows[1].tone).toBeUndefined();
  });

  it("counts goals on track", () => {
    const r = goalsReply({
      lang: "en",
      essentials: 3000,
      emergencyMonths: 3,
      currency: "MYR",
      canWrite: true,
      goals: [
        { name: "Emergency fund", currency: "MYR", saved: "4500.00", target: "9000.00", percent: 50, status: "on_track", neededPerMonth: 500, targetDate: "2027-09-30", isEmergencyFund: true },
        { name: "Laptop", currency: "MYR", saved: "200.00", target: "3500.00", percent: 5, status: "behind", neededPerMonth: 800, targetDate: "2027-03-31", isEmergencyFund: false },
      ],
    });
    expect(r.title).toBe("1 of 2 goals on track");
    expect(r.lines[0]).toBe("Your emergency fund covers about 1.5 months of essentials (target 3).");
    expect(r.rows[1].note).toBe("Behind · needs RM 800.00 a month to 31 March 2027");
  });

  it("lists pots without a target", () => {
    const pot = { currency: "MYR", target: null, percent: null, status: "no_target" as const, neededPerMonth: null, targetDate: null, isEmergencyFund: false };
    const r = goalsReply({
      lang: "en",
      essentials: 0,
      emergencyMonths: 3,
      currency: "MYR",
      canWrite: true,
      goals: [
        { ...pot, name: "Card", saved: "85.00", cardName: "UOB" },
        { ...pot, name: "Trips", saved: "50.00" },
      ],
    });
    expect(r.title).toBe("2 pots, none with a target date");
    expect(r.rows.map((x) => [x.value, x.note])).toEqual([
      ["RM 85.00", "For paying UOB"],
      ["RM 50.00", "No target"],
    ]);
  });

  const car: DebtLine = { name: "Saga loan", kind: "car", currency: "MYR", owed: "18000.00", paymentsLeft: 40, payoffMonth: "2030-04", neverPaidOff: false, paid: false, dueDate: "2026-12-15", interestRate: null };
  const card: DebtLine = { ...car, name: "Maybank Visa", kind: "card", owed: "1820.00", paymentsLeft: null, payoffMonth: null, paid: true, dueDate: null, interestRate: "15" };

  it("answers about one debt", () => {
    const r = debtsReply({ lang: "en", debts: [car, card], filter: "car", currency: "MYR" });
    expect(r.title).toBe("Saga loan: RM 18,000.00 left");
    expect(r.lines).toEqual(["Paid off around April 2030, 40 payments left.", "This month: not paid yet, due 15 Dec.", "Add its interest rate for better advice."]);
  });

  it("totals all debts in Malay", () => {
    const r = debtsReply({ lang: "ms", debts: [car, card], filter: null, currency: "MYR" });
    expect(r.title).toBe("Jumlah hutang RM 19,820.00");
    expect(r.lines).toEqual(["Belum dibayar bulan ini: Saga loan."]);
  });

  it("declines investment questions", () => {
    expect(investmentReply("ms").title).toContain("bajet, simpanan dan hutang");
  });

  it("formats months in both languages", () => {
    expect(fmtMonth("2027-03", "en")).toBe("March 2027");
    expect(fmtMonth("2027-03", "ms")).toBe("Mac 2027");
  });

  it("suggestions are questions the reader understands", () => {
    const intents = (lang: "en" | "ms") => suggestions(lang).map((q) => parseQuestion(q, TODAY).intent);
    expect(intents("en")).toEqual(["afford", "free", "priorities", "spending", "goals", "debts"]);
    expect(intents("ms")).toEqual(["afford", "free", "priorities", "spending", "goals", "debts"]);
  });
});
