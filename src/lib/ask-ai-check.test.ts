import { describe, expect, it } from "vitest";
import { checkRead, checkWording, numbersIn, readInstructions, wordInput, wordInstructions, wordSource } from "./ask-ai-check";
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
  const ok = (raw: unknown, lang: "en" | "ms" = "en", maxLines = 3) => checkWording(raw, { source, lang, maxLines });

  it("accepts a reply that keeps the numbers, with or without .00", () => {
    const raw = { lines: ["Yes, you can! You've got RM 2,300 free after bills, so the phone still leaves you RM 300.00."] };
    expect(ok(raw)).toEqual({ lines: raw.lines });
  });

  it("rejects new or worked-out numbers", () => {
    expect(checkWording({ lines: ["You have about RM 2,000 spare."] }, { source: ["You have RM 2,300.00 free."], lang: "en", maxLines: 3 })).toEqual({ reason: "a number not in the answer" });
    expect(ok({ lines: ["You'd still have RM 300.00, around 13% of it."] })).toEqual({ reason: "a number not in the answer" });
  });

  it("rejects the wrong language", () => {
    expect(ok({ lines: ["Yes, you can afford it with RM 300.00 left."] }, "ms")).toEqual({ reason: "wrong language" });
    const ms = { lines: ["Boleh! Selepas bil, anda masih ada RM 2,300 dan baki RM 300 untuk bulan ini."] };
    expect(ok(ms, "ms")).toEqual({ lines: ms.lines });
  });

  it("rejects too many lines, links and odd shapes", () => {
    expect(ok({ lines: ["a", "b", "c"] }, "en", 2)).toEqual({ reason: "too long" });
    expect(ok({ lines: ["See https://example.com for more."] })).toEqual({ reason: "link or markup" });
    expect(ok({ lines: [] })).toEqual({ reason: "empty" });
    expect(ok({ text: "hi" })).toEqual({ reason: "not the expected shape" });
  });

  it("strips list markers and bold", () => {
    expect(ok({ lines: ["- **Yes**, you can buy it."] })).toEqual({ lines: ["Yes, you can buy it."] });
  });

  it("allows numbers from the detail rows", () => {
    const answer = { question: "is my rainy day stash ok", title: "7 goals, none with a target date", lines: [], rows: [{ label: "Emergency Fund", value: "RM 479.82 / RM 1,000.00", note: "47% saved, no target date" }] };
    const raw = { lines: ["Your Emergency Fund is 47% of the way, RM 479.82 of RM 1,000."] };
    expect(checkWording(raw, { source: wordSource(answer), lang: "en", maxLines: 3 })).toEqual({ lines: raw.lines });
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
    expect(wordInput({ question: "q?", title: "T", lines: ["one", "two"], rows: [] })).toBe("Question: q?\nAnswer: T\n- one\n- two");
    expect(wordInput({ question: "q?", title: "T", lines: [], rows: [{ label: "A", value: "RM 1.00", note: "n" }, { label: "B", value: "2" }] })).toBe(
      "Question: q?\nAnswer: T\nDetails:\n- A: RM 1.00 (n)\n- B: 2",
    );
  });
});

describe("aiNote", () => {
  it("says what the model did", () => {
    expect(aiNote("en", "Gemini", false, null)).toBeUndefined();
    expect(aiNote("en", "Gemini", true, null)?.note).toMatch(/^Question read by Gemini\./);
    expect(aiNote("ms", "Gemini", true, ["a"])).toMatchObject({ note: expect.stringMatching(/^Soalan dibaca dan jawapan diolah oleh Gemini/), plain: { lines: ["a"] } });
  });
});
