export const COLOMBO_TIME_ZONE = "Asia/Colombo";
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function isValidDateOnly(dateStr: string): boolean {
  if (!DATE_ONLY_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return false;
  const utc = new Date(Date.UTC(y, m - 1, d));
  return (
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() === m - 1 &&
    utc.getUTCDate() === d
  );
}

export function parseDateOnlyToUtcDayNumber(dateStr: string): number | null {
  if (!isValidDateOnly(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function getColomboTodayDateStr(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: COLOMBO_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback to fixed UTC+05:30 offset (Sri Lanka has no DST)
  }
  const shifted = new Date(now.getTime() + (5 * 60 + 30) * 60_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function diffCalendarDays(
  targetDateStr: string,
  referenceDateStr: string
): number | null {
  const targetDay = parseDateOnlyToUtcDayNumber(targetDateStr);
  const refDay = parseDateOnlyToUtcDayNumber(referenceDateStr);
  if (targetDay === null || refDay === null) return null;
  return targetDay - refDay;
}

export function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const dayNum = parseDateOnlyToUtcDayNumber(dateStr);
  if (dayNum === null) return dateStr;
  const next = new Date((dayNum + deltaDays) * DAY_MS);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Returns the 7 calendar dates (Monday..Sunday) for the week containing anchorDateStr.
 */
export function getColomboWeekDates(anchorDateStr: string): string[] {
  const dayNum = parseDateOnlyToUtcDayNumber(anchorDateStr);
  if (dayNum === null) return [];
  const utc = new Date(dayNum * DAY_MS);
  const jsDay = utc.getUTCDay(); // 0=Sun..6=Sat
  const offsetFromMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = addDaysToDateStr(anchorDateStr, offsetFromMonday);
  return Array.from({ length: 7 }, (_, i) => addDaysToDateStr(monday, i));
}

export function formatColomboDateShort(dateStr: string): string {
  const dayNum = parseDateOnlyToUtcDayNumber(dateStr);
  if (dayNum === null) return dateStr || "Unscheduled";
  const utc = new Date(dayNum * DAY_MS);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(utc);
}

export function formatColomboDateFull(dateStr: string): string {
  const dayNum = parseDateOnlyToUtcDayNumber(dateStr);
  if (dayNum === null) return dateStr || "Unscheduled";
  const utc = new Date(dayNum * DAY_MS);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(utc);
}
