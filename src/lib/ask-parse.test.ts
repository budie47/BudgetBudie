import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findAmount, findBy, findSpendingMonth, parseQuestion } from "./ask-parse";

const TODAY = "2026-12-09";

// The 32 questions the local AI models were tested with (bench/llm).
type BenchQuestion = { id: string; text: string; expect: { intent: string; amount?: number | null; by?: string | null } };
const bench: BenchQuestion[] = JSON.parse(readFileSync(join(__dirname, "../../bench/llm/questions.json"), "utf8"));

describe("parseQuestion on the AI benchmark questions", () => {
  for (const q of bench) {
    it(`${q.id}: ${q.text}`, () => {
      const p = parseQuestion(q.text, TODAY);
      expect(p.intent).toBe(q.expect.intent);
      if (q.expect.intent === "afford") {
        expect(p.amount).toBe(q.expect.amount ?? null);
        expect(p.by?.slice(0, 7) ?? null).toBe(q.expect.by ?? null);
      }
    });
  }
});

describe("findAmount", () => {
  const cases: [string, number | null][] = [
    ["rm3.5k", 3500],
    ["rm 2,399.90", 2399.9],
    ["RM 2 ribu".toLowerCase(), 2000],
    ["2k", 2000],
    ["dalam 3 ribu", 3000],
    ["450 ringgit", 450],
    ["seribu lima ratus", 1500],
    ["dua ribu lima ratus", 2500],
    ["tiga ratus lima puluh", 350],
    ["dua belas ribu", 12000],
    ["spend 450 on dinner", 450],
    ["iphone 17 pro", null],
    ["ps5 hujung tahun", null],
    ["in 6 months", null],
    ["by march 2027", null],
    ["lima orang", null],
  ];
  for (const [text, want] of cases) {
    it(text, () => expect(findAmount(` ${text} `)?.value ?? null).toBe(want));
  }
});

describe("findBy", () => {
  const cases: [string, string | null][] = [
    ["hujung tahun", "2026-12-31"],
    ["end of the year", "2026-12-31"],
    ["bulan depan", "2027-01-31"],
    ["hujung bulan depan", "2027-01-31"],
    ["this month", "2026-12-31"],
    ["next year", "2027-12-31"],
    ["by march", "2027-03-31"],
    ["by mac", "2027-03-31"],
    ["bulan mei", "2027-05-31"],
    ["may i buy it", null],
    ["a new mac", null],
    ["jun 2028", "2028-06-30"],
    ["by 25 dec", "2026-12-25"],
    ["by 5 dec", "2027-12-05"],
    ["31/1", "2027-01-31"],
    ["rm1.2k", null],
    ["in 6 months", "2027-06-30"],
    ["dalam 3 bulan", "2027-03-31"],
    ["in 2 weeks", "2026-12-23"],
    ["sebelum raya", "2027-03-10"],
    ["by raya haji", "2027-05-17"],
    ["by cny", "2027-02-06"],
    ["christmas", "2026-12-25"],
    ["2027-04-01", "2027-04-01"],
    ["2026-01-01", null],
  ];
  for (const [text, want] of cases) {
    it(text, () => expect(findBy(` ${text} `, TODAY)).toBe(want));
  }
});

describe("findSpendingMonth", () => {
  it("defaults to this month", () => expect(findSpendingMonth(" where did my money go ", TODAY)).toBe("2026-12"));
  it("reads last month", () => expect(findSpendingMonth(" bulan lepas ", TODAY)).toBe("2026-11"));
  it("reads a past month name", () => expect(findSpendingMonth(" in october ", TODAY)).toBe("2026-10"));
  it("puts a later month name in last year", () => expect(findSpendingMonth(" in december ", "2026-03-05")).toBe("2025-12"));
});

describe("parseQuestion details", () => {
  it("finds what's being bought", () => {
    expect(parseQuestion("Can I afford a new laptop for RM3,500?", TODAY).item).toBe("laptop");
    expect(parseQuestion("Can afford tak iPhone 17 RM5.5k this month?", TODAY).item).toBe("iPhone 17");
    expect(parseQuestion("Duit cukup tak for Bali trip RM4k in 6 months?", TODAY).item).toBe("Bali trip");
    expect(parseQuestion("can we buy a PS5 for RM2,399?", TODAY).item).toBe("PS5");
    expect(parseQuestion("boleh beli peti sejuk RM2,800?", TODAY).item).toBe("peti sejuk");
  });

  it("detects the language", () => {
    expect(parseQuestion("Boleh ke saya beli peti sejuk baru RM2,800?", TODAY).lang).toBe("ms");
    expect(parseQuestion("Can I afford a new laptop for RM3,500?", TODAY).lang).toBe("en");
    expect(parseQuestion("boleh ke aku beli PS5 hujung tahun?", TODAY).lang).toBe("ms");
  });

  it("buying gold is an afford question, investing in it isn't", () => {
    expect(parseQuestion("boleh beli rantai emas RM2,000?", TODAY).intent).toBe("afford");
    expect(parseQuestion("should I buy gold?", TODAY).intent).toBe("investment");
  });

  it("an extra debt payment is a debts question", () => {
    expect(parseQuestion("should I pay RM500 extra on my car loan?", TODAY)).toMatchObject({ intent: "debts", debt: "car" });
  });

  it("a savings goal question without a price stays a goals question", () => {
    expect(parseQuestion("how much should I save for my emergency fund?", TODAY).intent).toBe("goals");
  });

  it("asks for help on greetings", () => {
    expect(parseQuestion("hi", TODAY).intent).toBe("other");
    expect(parseQuestion("tolong", TODAY).intent).toBe("other");
  });
});

describe("follow-ups", () => {
  const prev = { intent: "afford" as const, amount: 3500, by: null, item: "laptop", month: null, debt: null };

  it("keeps the price and item when only a date is given", () => {
    expect(parseQuestion("what about by June?", TODAY, prev)).toMatchObject({ intent: "afford", amount: 3500, by: "2027-06-30", item: "laptop", followUp: true });
  });

  it("changes the price", () => {
    expect(parseQuestion("kalau RM 2,000?", TODAY, prev)).toMatchObject({ intent: "afford", amount: 2000, item: "laptop", followUp: true });
  });

  it("answers the missing price", () => {
    const missing = { ...prev, amount: null, by: "2026-12-31", item: "ps5" };
    expect(parseQuestion("RM2,400", TODAY, missing)).toMatchObject({ intent: "afford", amount: 2400, by: "2026-12-31", item: "ps5" });
  });

  it("'now' drops the date", () => {
    expect(parseQuestion("and now?", TODAY, { ...prev, by: "2027-06-30" })).toMatchObject({ intent: "afford", by: null, followUp: true });
  });

  it("switches month for spending", () => {
    const spending = { intent: "spending" as const, amount: null, by: null, item: null, month: "2026-12", debt: null };
    expect(parseQuestion("what about last month?", TODAY, spending)).toMatchObject({ intent: "spending", month: "2026-11", followUp: true });
  });

  it("a new question isn't a follow-up", () => {
    expect(parseQuestion("What should I pay off first?", TODAY, prev)).toMatchObject({ intent: "priorities", followUp: false });
  });
});

describe("more phrasings", () => {
  const cases: [string, string, number | null, string | null][] = [
    ["can I get a new phone?", "afford", null, null],
    ["Mampu ke saya beli kereta baru RM 90k tahun depan?", "afford", 90000, "2027-12-31"],
    ["How much did I spend on food this month?", "spending", null, null],
    ["Bila hutang PTPTN saya habis?", "debts", null, null],
    ["Patut bayar kad kredit dulu ke simpan?", "priorities", null, null],
    ["Should I save or pay my loan?", "priorities", null, null],
    ["I got RM 3,000 bonus, what should I do?", "priorities", null, null],
    ["Nak pergi Bangkok RM 3k Mac nanti boleh?", "afford", 3000, "2027-03-31"],
    ["berapa perlu simpan sebulan untuk umrah 15k?", "afford", 15000, null],
    ["Where can I cut back?", "spending", null, null],
    ["How are my goals?", "goals", null, null],
    ["what's my total debt", "debts", null, null],
    ["nak bagi duit raya 500 cukup tak", "afford", 500, "2027-03-10"],
    ["Can we go to Japan next year? budget 12k", "afford", 12000, "2027-12-31"],
    ["how much free money do I have?", "free", null, null],
    ["berapa duit aku boleh guna sekarang?", "free", null, null],
    ["berapa baki duit aku sampai gaji?", "free", null, null],
    ["berapa baki pinjaman rumah?", "debts", null, null],
    ["give me advice", "priorities", null, null],
  ];
  for (const [text, intent, amount, by] of cases) {
    it(text, () => {
      const p = parseQuestion(text, TODAY);
      expect([p.intent, p.amount, p.by]).toEqual([intent, amount, by]);
    });
  }
});
