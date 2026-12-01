// Date helpers. Transaction dates are plain calendar dates ("2026-11-27") in
// the household's time zone, so "today" depends on that zone, not the server's.

export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

/** "2026-11" → { start: "2026-11-01", end: "2026-11-30" } */
export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, "0")}` };
}

export function isValidMonth(value: string | undefined): value is string {
  return !!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function isValidDate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Whole months from `from` to `to` ("2026-09" → "2026-11" is 2). Accepts "YYYY-MM" or "YYYY-MM-DD". */
export function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

/** Days left in the month including today, e.g. 4 on 27 November. */
export function daysLeftInMonth(today: string): number {
  const { end } = monthRange(today.slice(0, 7));
  return Number(end.slice(8, 10)) - Number(today.slice(8, 10)) + 1;
}

export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-MY", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
}

/** Day heading for lists: "Today", "Yesterday", or "Wed 26 Nov". */
export function formatDayLabel(dateStr: string, today: string): string {
  if (dateStr === today) return "Today";
  const t = new Date(`${today}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  if (t.toISOString().slice(0, 10) === dateStr) return "Yesterday";
  const d = new Date(`${dateStr}T00:00:00Z`);
  const sameYear = dateStr.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat("en-MY", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
    timeZone: "UTC",
  }).format(d);
}

export function formatDate(dateStr: string): string {
  return new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${dateStr}T00:00:00Z`),
  );
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The due date in `month` for a due day, moved back to the last day of short months. */
export function dueDateIn(month: string, dueDay: number): string {
  const { end } = monthRange(month);
  const day = Math.min(dueDay, Number(end.slice(8, 10)));
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** The next due date on or after `today`, and the one before it. */
export function dueDates(today: string, dueDay: number): { next: string; previous: string } {
  const month = today.slice(0, 7);
  const thisMonth = dueDateIn(month, dueDay);
  const next = thisMonth >= today ? thisMonth : dueDateIn(shiftMonth(month, 1), dueDay);
  return { next, previous: dueDateIn(shiftMonth(next.slice(0, 7), -1), dueDay) };
}

/** "Mar 2030" */
export function formatShortMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-MY", { month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
}

/** "Dec", or "December" when long. */
export function monthName(month: string, style: "short" | "long" = "short"): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-MY", { month: style, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** "5 Dec" */
export function formatDayMonth(dateStr: string): string {
  return new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${dateStr}T00:00:00Z`),
  );
}

/** "20 Dec – 24 Dec 2026", or with both years when they differ. */
export function formatDateRange(start: string, end: string): string {
  return start.slice(0, 4) === end.slice(0, 4) ? `${formatDayMonth(start)} – ${formatDate(end)}` : `${formatDate(start)} – ${formatDate(end)}`;
}

/**
 * The next date a repeating bill falls on. Monthly and yearly bills keep
 * `anchorDay` (moved back to the last day in short months, then forward
 * again), so a bill on the 31st is on 28 Feb and then 31 Mar.
 */
export function nextOccurrence(dateStr: string, frequency: "weekly" | "monthly" | "yearly", every: number, anchorDay: number): string {
  if (frequency === "weekly") return addDays(dateStr, 7 * every);
  const months = frequency === "yearly" ? 12 * every : every;
  return dueDateIn(shiftMonth(dateStr.slice(0, 7), months), anchorDay);
}
