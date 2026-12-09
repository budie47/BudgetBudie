import { describe, expect, it } from "vitest";
import { checkRead, checkWording, numbersIn, readInstructions, wordInput, wordInstructions } from "./ask-ai-check";
import { aiNote } from "./ask-words";

const today = "2026-12-09";
const base = { intent: "other", amount: null, by: null, item: null, month: null, debt: null, lang: "en" } as const;

describe("checkRead", () => {
  it("accepts a good reading", () => {
    const p = checkRead({ ...base, intent: "afford", amount: 1800, by: "2027-03-10", item: "new laptop" }, { question: "thinking of getting a new laptop around 1800 before raya", today, prev: null });
    expect(p).toEqual({ intent: "afford", amount: 1800, by: "2027-03-10", item: "new laptop", month: null, debt: null, lang: "en", followUp: false });
  });

  it("prefers the rules' price when the question has one", () => {
    const p = checkRead({ ...base, intent: "afford", amount: 2.4, item: "PS5" }, { question: "PS5 RM2.4k worth it?", today, prev: null });
    expect(p?.amount).toBe(2400);
  });

  it("drops a price the question never gave", () => {
    const p = checkRead({ ...base, intent: "afford", amount: 5000, item: "car" }, { question: "should I get a car", today, prev: null });
    expect(p?.amount).toBeNull();
  });

  it("keeps a price carried on from the last question", () => {
    const prev = { intent: "afford", amount: 3000, by: null, item: "sofa", month: null, debt: null } as const;
    const p = checkRead({ ...base, intent: "afford", amount: 3000, by: "2027-06-30", item: "sofa" }, { question: "what if I wait until mid next year", today, prev });
    expect(p?.amount).toBe(3000);
  });

  it("allows prices in words", () => {
    const p = checkRead({ ...base, intent: "afford", amount: 2000, lang: "ms" }, { question: "mampu tak nak tukar fon dua ribu", today, prev: null });
    expect(p?.amount).toBe(2000);
  });

  it("drops past or far-off dates and bad months", () => {
    expect(checkRead({ ...base, intent: "afford", by: "2026-01-01" }, { question: "x", today, prev: null })?.by).toBeNull();
    expect(checkRead({ ...base, intent: "afford", by: "2040-01-01" }, { question: "x", today, prev: null })?.by).toBeNull();
    expect(checkRead({ ...base, intent: "afford", by: "2027-02-30" }, { question: "x", today, prev: null })?.by).toBeNull();
    expect(checkRead({ ...base, intent: "spending", month: "2027-05" }, { question: "x", today, prev: null })?.month).toBe("2026-12");
    expect(checkRead({ ...base, intent: "spending", month: "2026-10" }, { question: "x", today, prev: null })?.month).toBe("2026-10");
  });

  it("only keeps fields that belong to the intent", () => {
    const p = checkRead({ ...base, intent: "debts", amount: 100, by: "2027-01-01", item: "x", month: "2026-11", debt: "car" }, { question: "kereta 100", today, prev: null });
    expect(p).toMatchObject({ intent: "debts", amount: null, by: null, item: null, month: null, debt: "car" });
  });

  it("rejects anything that isn't the expected shape", () => {
    expect(checkRead({ ...base, intent: "lottery" }, { question: "x", today, prev: null })).toBeNull();
    expect(checkRead("free", { question: "x", today, prev: null })).toBeNull();
    expect(checkRead(null, { question: "x", today, prev: null })).toBeNull();
  });

  it("trims long items", () => {
    const p = checkRead({ ...base, intent: "afford", item: `  ${"very ".repeat(20)} ` }, { question: "x", today, prev: null });
    expect(p?.item?.length).toBeLessThanOrEqual(40);
  });
});

describe("numbersIn", () => {
  it("writes numbers plainly", () => {
    expect([...numbersIn("RM 1,250.00 by 10 March 2027, 3.5% and 12")]).toEqual(["1250", "10", "2027", "3.5", "12"]);
  });
});

describe("checkWording", () => {
  const source = ["Can I afford a RM 2,000 phone?", "Yes, from what's free this month", "You have RM 2,300.00 free after bills.", "That leaves RM 300.00."];

  it("accepts a rewording that keeps the numbers", () => {
    const raw = { lines: ["Yes, you can. You have RM 2,300.00 free after bills, so the phone leaves you RM 300.00."] };
    expect(checkWording(raw, { source, lang: "en", maxLines: 4 })).toEqual(raw.lines);
  });

  it("rejects new or changed numbers", () => {
    expect(checkWording({ lines: ["You have about RM 2,000 spare."] }, { source: ["You have RM 2,300.00 free."], lang: "en", maxLines: 4 })).toBeNull();
    expect(checkWording({ lines: ["You'd still have RM 300.00, around 13% of it."] }, { source, lang: "en", maxLines: 4 })).toBeNull();
  });

  it("rejects the wrong language", () => {
    expect(checkWording({ lines: ["Yes, you can afford it with RM 300.00 left."] }, { source, lang: "ms", maxLines: 4 })).toBeNull();
    const ms = { lines: ["Ya, anda boleh beli telefon ini. Selepas bil, anda ada RM 2,300.00 dan masih tinggal RM 300.00 untuk bulan ini."] };
    expect(checkWording(ms, { source, lang: "ms", maxLines: 4 })).toEqual(ms.lines);
  });

  it("rejects too many lines, links and odd shapes", () => {
    expect(checkWording({ lines: ["a", "b", "c"] }, { source, lang: "en", maxLines: 2 })).toBeNull();
    expect(checkWording({ lines: ["See https://example.com for more."] }, { source, lang: "en", maxLines: 4 })).toBeNull();
    expect(checkWording({ lines: [] }, { source, lang: "en", maxLines: 4 })).toBeNull();
    expect(checkWording({ text: "hi" }, { source, lang: "en", maxLines: 4 })).toBeNull();
  });

  it("strips list markers and bold", () => {
    expect(checkWording({ lines: ["- **Yes**, you can buy it."] }, { source, lang: "en", maxLines: 4 })).toEqual(["Yes, you can buy it."]);
  });
});

describe("prompts", () => {
  it("include today, the currency and the last reading", () => {
    const text = readInstructions({ today, currency: "MYR", prev: { intent: "afford", amount: 3000, by: null, item: "sofa", month: null, debt: null } });
    expect(text).toContain("Today is 2026-12-09");
    expect(text).toContain("MYR");
    expect(text).toContain('"item":"sofa"');
    expect(readInstructions({ today, currency: "MYR", prev: null })).not.toContain("previous question");
  });

  it("ask for the right language and list the answer", () => {
    expect(wordInstructions("ms")).toContain("Malay");
    expect(wordInput({ question: "q?", title: "T", lines: ["one", "two"] })).toBe("Question: q?\nAnswer title: T\nAnswer:\n- one\n- two");
  });
});

describe("aiNote", () => {
  it("says what the model did", () => {
    expect(aiNote("en", "Gemini", false, null)).toBeUndefined();
    expect(aiNote("en", "Gemini", true, null)?.note).toMatch(/^Question read by Gemini\./);
    expect(aiNote("ms", "Gemini", true, ["a"])).toMatchObject({ note: expect.stringMatching(/^Soalan dibaca dan jawapan diolah oleh Gemini/), plain: { lines: ["a"] } });
  });
});
