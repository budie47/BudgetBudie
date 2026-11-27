import { describe, expect, it } from "vitest";
import {
  allocateProportionally,
  convertAmount,
  divideRates,
  formatRate,
  impliedRate,
  isValidRate,
  compareAmounts,
  divideAmount,
  formatAmount,
  formatMoney,
  parseAmount,
  percentOf,
  subtractAmounts,
  sumAmounts,
  toFixed2,
} from "./money";

describe("parseAmount", () => {
  it("accepts plain and grouped amounts", () => {
    expect(parseAmount("83.85")).toEqual({ ok: true, value: "83.85" });
    expect(parseAmount("1,234.5")).toEqual({ ok: true, value: "1234.50" });
    expect(parseAmount("RM 12")).toEqual({ ok: true, value: "12.00" });
    expect(parseAmount(".5")).toEqual({ ok: true, value: "0.50" });
    expect(parseAmount("007.10")).toEqual({ ok: true, value: "7.10" });
  });

  it("rejects bad input", () => {
    expect(parseAmount("").ok).toBe(false);
    expect(parseAmount("12.345").ok).toBe(false);
    expect(parseAmount("abc").ok).toBe(false);
    expect(parseAmount("0").ok).toBe(false);
    expect(parseAmount("-5").ok).toBe(false);
  });

  it("allows negative and zero when asked", () => {
    expect(parseAmount("-1,200.00", { allowNegative: true })).toEqual({ ok: true, value: "-1200.00" });
    expect(parseAmount("0", { allowZero: true })).toEqual({ ok: true, value: "0.00" });
  });
});

describe("formatting", () => {
  it("normalises database values", () => {
    expect(toFixed2("83.8")).toBe("83.80");
    expect(toFixed2("-0.00")).toBe("0.00");
    expect(toFixed2(null)).toBe("0.00");
  });

  it("formats with grouping and currency", () => {
    expect(formatAmount("1234567.5")).toBe("1,234,567.50");
    expect(formatMoney("83.85")).toBe("RM 83.85");
    expect(formatMoney("-1245", "MYR")).toBe("−RM 1,245.00");
    expect(formatMoney("450", "THB")).toBe("฿ 450.00");
  });

  it("sums exactly", () => {
    expect(sumAmounts(["0.10", "0.20"])).toBe("0.30");
    expect(sumAmounts(["83.85", "-100.00"])).toBe("-16.15");
    expect(sumAmounts([])).toBe("0.00");
  });

  it("subtracts, compares, divides and gives percentages", () => {
    expect(subtractAmounts("1200.00", "1255.50")).toBe("-55.50");
    expect(compareAmounts("10.00", "9.99")).toBe(1);
    expect(compareAmounts("-1.00", "0")).toBe(-1);
    expect(compareAmounts("5", "5.00")).toBe(0);
    expect(divideAmount("1787.40", 4)).toBe("446.85");
    expect(divideAmount("10.00", 3)).toBe("3.33");
    expect(percentOf("980", "1200")).toBe(81.6);
    expect(percentOf("5", "0")).toBe(100);
  });

  it("allocates adjustments proportionally and exactly", () => {
    expect(allocateProportionally(["64.95", "18.90"], "5.03")).toEqual(["3.90", "1.13"]);
    expect(allocateProportionally(["10.00", "10.00", "10.00"], "1.00")).toEqual(["0.34", "0.33", "0.33"]);
    expect(allocateProportionally(["83.87"], "-0.02")).toEqual(["-0.02"]);
    expect(allocateProportionally(["0.00"], "5.00")).toEqual(["5.00"]);
    const parts = allocateProportionally(["12.50", "9.00", "2.50"], "5.10");
    expect(sumAmounts(parts)).toBe("5.10");
  });

  it("keeps sen exact where floats would drift", () => {
    expect(formatAmount("0.30")).toBe("0.30");
    expect(formatAmount("100000000000.01")).toBe("100,000,000,000.01");
  });
});

describe("exchange rates", () => {
  it("converts and rounds half up to the sen", () => {
    expect(convertAmount("450.00", "0.1216970000")).toBe("54.76");
    expect(convertAmount("100000.00", "0.000225")).toBe("22.50");
    expect(convertAmount("10.00", "0.12345")).toBe("1.23");
    expect(convertAmount("10.00", "0.1235")).toBe("1.24");
  });
  it("works out the rate from two amounts", () => {
    expect(impliedRate("450.00", "54.76")).toBe("0.1216888889");
    expect(impliedRate("0.00", "1.00")).toBe("0.0000000000");
  });
  it("divides rates for cross rates", () => {
    expect(divideRates("0.1216970000", "3.1973")).toBe("0.0380624277");
  });
  it("validates and formats rates", () => {
    expect(isValidRate("0.1217")).toBe(true);
    expect(isValidRate("0")).toBe(false);
    expect(isValidRate("-1")).toBe(false);
    expect(isValidRate("abc")).toBe(false);
    expect(formatRate("0.1216970000")).toBe("0.1217");
    expect(formatRate("0.000225")).toBe("0.000225");
    expect(formatRate("4.1225")).toBe("4.1225");
  });
});
