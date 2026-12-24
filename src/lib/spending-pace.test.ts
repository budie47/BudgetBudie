import { describe, expect, it } from "vitest";
import { spendingPace } from "./spending-pace";

describe("spendingPace", () => {
  it("adds up each day exactly, including days with nothing and several amounts", () => {
    const p = spendingPace(
      [
        { date: "2026-12-01", total: "0.10" },
        { date: "2026-12-01", total: "0.20" },
        { date: "2026-12-03", total: "83.85" },
      ],
      "2026-12-04",
    );
    expect(p.running).toEqual(["0.00", "0.30", "0.30", "84.15", "84.15"]);
    expect(p.daysInMonth).toBe(31);
  });

  it("estimates the month at the same daily rate", () => {
    const p = spendingPace([{ date: "2026-12-05", total: "3086.40" }], "2026-12-24");
    expect(p.estimate).toBeCloseTo(3986.6, 2);
  });

  it("gives no estimate in the first days, on the last day, or with nothing spent", () => {
    const spent = [{ date: "2026-12-01", total: "1200.00" }];
    expect(spendingPace(spent, "2026-12-06").estimate).toBeNull();
    expect(spendingPace(spent, "2026-12-07").estimate).not.toBeNull();
    expect(spendingPace(spent, "2026-12-31").estimate).toBeNull();
    expect(spendingPace([], "2026-12-20").estimate).toBeNull();
  });

  it("keeps later entries off the running total but never estimates below them", () => {
    const p = spendingPace(
      [
        { date: "2026-02-02", total: "100.00" },
        { date: "2026-02-27", total: "900.00" },
      ],
      "2026-02-14",
    );
    expect(p.daysInMonth).toBe(28);
    expect(p.running.at(-1)).toBe("100.00");
    expect(p.estimate).toBe(1000);
  });
});
