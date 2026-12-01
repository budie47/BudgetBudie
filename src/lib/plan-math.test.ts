import { describe, expect, it } from "vitest";
import { dueDateIn, dueDates, formatDateRange, nextOccurrence } from "./dates";
import { debtMonthStatus, goalProjection, payoffMonths } from "./plan-math";

describe("payoffMonths", () => {
  it("divides evenly without interest", () => {
    expect(payoffMonths(38420, 980)).toBe(40);
    expect(payoffMonths(9800, 980)).toBe(10);
  });
  it("accounts for interest on the remaining balance", () => {
    // RM 300,000 at 4% over 30 years is about RM 1,432.25 a month.
    expect(payoffMonths(300000, 1432.25, 4)).toBe(360);
  });
  it("returns null when the payment doesn't cover the interest", () => {
    expect(payoffMonths(10000, 30, 4)).toBeNull();
    expect(payoffMonths(10000, 0)).toBeNull();
  });
  it("is zero when nothing is owed", () => {
    expect(payoffMonths(0, 100)).toBe(0);
  });
});

describe("goalProjection", () => {
  it("works out what's needed each month until the target month", () => {
    const p = goalProjection({ saved: 4100, target: 12000, pace: 300, today: "2026-11-27", targetDate: "2027-12-31" });
    expect(p.monthsLeft).toBe(14);
    expect(p.neededPerMonth).toBeCloseTo(564.29, 2);
    expect(p.status).toBe("behind");
  });
  it("is on track when the recent pace is enough", () => {
    const p = goalProjection({ saved: 14200, target: 30000, pace: 1000, today: "2026-11-27", targetDate: "2028-06-30" });
    expect(p.status).toBe("on_track");
    expect(p.monthsAtPace).toBe(16);
  });
  it("handles goals without a date, and finished goals", () => {
    expect(goalProjection({ saved: 2300, target: 8000, pace: 0, today: "2026-11-27", targetDate: null }).status).toBe("no_date");
    expect(goalProjection({ saved: 9000, target: 8000, pace: 0, today: "2026-11-27", targetDate: null }).status).toBe("done");
  });
});

describe("due dates", () => {
  it("moves a due day past the end of a short month to its last day", () => {
    expect(dueDateIn("2027-02", 31)).toBe("2027-02-28");
    expect(dueDateIn("2028-02", 30)).toBe("2028-02-29");
  });
  it("finds the next due date on or after today, and the one before", () => {
    expect(dueDates("2026-11-27", 30)).toEqual({ next: "2026-11-30", previous: "2026-10-30" });
    expect(dueDates("2026-11-27", 7)).toEqual({ next: "2026-12-07", previous: "2026-11-07" });
    expect(dueDates("2026-11-30", 30)).toEqual({ next: "2026-11-30", previous: "2026-10-30" });
    expect(dueDates("2027-01-31", 31)).toEqual({ next: "2027-01-31", previous: "2026-12-31" });
    expect(dueDates("2027-02-01", 31)).toEqual({ next: "2027-02-28", previous: "2027-01-31" });
  });
  it("formats date ranges", () => {
    expect(formatDateRange("2026-12-20", "2026-12-24")).toBe("20 Dec – 24 Dec 2026");
  });
});

describe("nextOccurrence", () => {
  it("keeps the day of the month, even after a short month", () => {
    expect(nextOccurrence("2027-01-31", "monthly", 1, 31)).toBe("2027-02-28");
    expect(nextOccurrence("2027-02-28", "monthly", 1, 31)).toBe("2027-03-31");
    expect(nextOccurrence("2026-11-07", "monthly", 3, 7)).toBe("2027-02-07");
  });
  it("handles weeks and years", () => {
    expect(nextOccurrence("2026-12-29", "weekly", 2, 29)).toBe("2027-01-12");
    expect(nextOccurrence("2028-02-29", "yearly", 1, 29)).toBe("2029-02-28");
  });
});

describe("debtMonthStatus", () => {
  const owing = { owedAtStart: "10000.00", owedAtEnd: "9500.00" };
  it("is paid once payments reach the minimum", () => {
    expect(debtMonthStatus({ ...owing, paid: "500.00", minimum: "500.00" })).toBe("paid");
    expect(debtMonthStatus({ ...owing, paid: "800.00", minimum: "500.00" })).toBe("paid");
  });
  it("is unpaid below the minimum or with no payment", () => {
    expect(debtMonthStatus({ ...owing, paid: "499.99", minimum: "500.00" })).toBe("unpaid");
    expect(debtMonthStatus({ ...owing, paid: "0", minimum: "500.00" })).toBe("unpaid");
  });
  it("counts any payment when there's no minimum", () => {
    expect(debtMonthStatus({ ...owing, paid: "50.00", minimum: null })).toBe("paid");
    expect(debtMonthStatus({ ...owing, paid: "0", minimum: null })).toBe("unpaid");
  });
  it("is paid when a smaller last payment clears the debt", () => {
    expect(debtMonthStatus({ paid: "120.00", minimum: "500.00", owedAtStart: "120.00", owedAtEnd: "0.00" })).toBe("paid");
  });
  it("has no status when nothing was owed", () => {
    expect(debtMonthStatus({ paid: "0", minimum: "100.00", owedAtStart: "0.00", owedAtEnd: "250.00" })).toBeNull();
  });
});
