import { describe, expect, it } from "vitest";
import { goalProjection } from "./plan-math";
import { cardCover, cardPayReminder, formatSource, parseSource } from "./pot-math";

const ID = "00000000-0000-4000-8000-0000000000aa";

describe("parseSource", () => {
  it("reads pots and accounts", () => {
    expect(parseSource(`pot:${ID}`)).toEqual({ kind: "pot", id: ID });
    expect(parseSource(`account:${ID}`)).toEqual({ kind: "account", id: ID });
    expect(formatSource({ kind: "pot", id: ID })).toBe(`pot:${ID}`);
  });
  it("rejects anything else", () => {
    for (const v of ["", "pot:", ID, `goal:${ID}`, `pot:${ID}x`, `pot:${ID}' or 1=1`]) expect(parseSource(v)).toBeNull();
  });
});

describe("cardCover", () => {
  it("shows what isn't covered", () => {
    expect(cardCover("-1200.00", "950.00")).toEqual({ owed: "1200.00", aside: "950.00", short: "250.00", extra: "0.00", payable: "950.00" });
  });
  it("never pays more than is owed", () => {
    expect(cardCover("-85.10", "100.00")).toEqual({ owed: "85.10", aside: "100.00", short: "0.00", extra: "14.90", payable: "85.10" });
  });
  it("handles a card in credit and an overdrawn pot", () => {
    expect(cardCover("20.00", "10.00")).toEqual({ owed: "0.00", aside: "10.00", short: "0.00", extra: "10.00", payable: "0.00" });
    expect(cardCover("-50.00", "-5.00")).toEqual({ owed: "50.00", aside: "0.00", short: "50.00", extra: "0.00", payable: "0.00" });
  });
});

describe("cardPayReminder", () => {
  const base = { today: "2027-01-01", payDay: 1, lastPaidOn: null, linkedOn: "2026-12-19", payable: "100.00" };
  it("reminds on the pay day and for ten days after", () => {
    expect(cardPayReminder(base)).toBe("2027-01-01");
    expect(cardPayReminder({ ...base, today: "2027-01-11" })).toBe("2027-01-01");
    expect(cardPayReminder({ ...base, today: "2027-01-12" })).toBeNull();
  });
  it("is quiet before the pay day", () => {
    expect(cardPayReminder({ ...base, today: "2026-12-31" })).toBeNull();
  });
  it("stops once paid, even a few days early", () => {
    expect(cardPayReminder({ ...base, today: "2027-01-03", lastPaidOn: "2027-01-02" })).toBeNull();
    expect(cardPayReminder({ ...base, lastPaidOn: "2026-12-29" })).toBeNull();
    expect(cardPayReminder({ ...base, lastPaidOn: "2026-12-01" })).toBe("2027-01-01");
  });
  it("skips pay days from before the pot was linked", () => {
    expect(cardPayReminder({ ...base, today: "2026-12-05", linkedOn: "2026-12-04" })).toBeNull();
  });
  it("needs a pay day and something to pay", () => {
    expect(cardPayReminder({ ...base, payDay: null })).toBeNull();
    expect(cardPayReminder({ ...base, payable: "0.00" })).toBeNull();
  });
  it("uses the last day in short months", () => {
    expect(cardPayReminder({ ...base, today: "2027-02-28", payDay: 31 })).toBe("2027-02-28");
  });
});

describe("a pot without a target", () => {
  it("has nothing to project", () => {
    expect(goalProjection({ saved: 50, target: null, pace: 10, today: "2026-12-19", targetDate: null }).status).toBe("no_target");
  });
});
