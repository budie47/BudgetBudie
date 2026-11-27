import { describe, expect, it } from "vitest";
import { parseCsv, parseCsvDate, toCsv } from "./csv";

describe("parseCsv", () => {
  it("handles quotes, commas inside quotes and CRLF", () => {
    expect(parseCsv('﻿Date,Description,Amount\r\n27/11/2026,"KEDAI ""SERI"" MURNI, KL",-83.85\r\n')).toEqual([
      ["Date", "Description", "Amount"],
      ["27/11/2026", 'KEDAI "SERI" MURNI, KL', "-83.85"],
    ]);
  });
  it("detects semicolons and tabs, and skips blank lines", () => {
    expect(parseCsv("a;b\n1;2\n\n")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("round-trips its own output", () => {
    const rows = [["Note", "Amount"], ['said "hi", then left', "12.50"], ["=SUM(A1)", "1"]];
    expect(parseCsv(toCsv(rows))).toEqual([rows[0], rows[1], ["'=SUM(A1)", "1"]]);
  });
});

describe("parseCsvDate", () => {
  it("reads day-first dates as Malaysian banks write them", () => {
    expect(parseCsvDate("27/11/2026")).toBe("2026-11-27");
    expect(parseCsvDate("1-2-26")).toBe("2026-02-01");
    expect(parseCsvDate("2026-11-27")).toBe("2026-11-27");
    expect(parseCsvDate("27 Nov 2026")).toBe("2026-11-27");
    expect(parseCsvDate("5 Ogos 2026")).toBe("2026-08-05");
    expect(parseCsvDate("27/11/2026 14:05")).toBe("2026-11-27");
  });
  it("rejects dates that don't exist", () => {
    expect(parseCsvDate("31/02/2026")).toBeNull();
    expect(parseCsvDate("hello")).toBeNull();
  });
});
