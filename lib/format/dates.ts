import { formatInTimeZone, toZonedTime, fromZonedTime } from "date-fns-tz";
import { addDays, differenceInCalendarDays } from "date-fns";

export const IST = "Asia/Kolkata";

type DateLike = Date | string | number;

const toDate = (d: DateLike) => (d instanceof Date ? d : new Date(d));

/** "2 Dec 2026" in IST. */
export function formatDate(d: DateLike): string {
  return formatInTimeZone(toDate(d), IST, "d MMM yyyy");
}

/** "2 Dec 2026, 09:15 IST". */
export function formatDateTime(d: DateLike): string {
  return `${formatInTimeZone(toDate(d), IST, "d MMM yyyy, HH:mm")} IST`;
}

/** "Wednesday, 2 December 2026". */
export function formatLongDate(d: DateLike): string {
  return formatInTimeZone(toDate(d), IST, "EEEE, d MMMM yyyy");
}

/** ISO calendar date (yyyy-MM-dd) as seen in IST. */
export function istDateString(d: DateLike = new Date()): string {
  return formatInTimeZone(toDate(d), IST, "yyyy-MM-dd");
}

/** Start of the IST day containing d, as a UTC Date. */
export function startOfIstDay(d: DateLike = new Date()): Date {
  return fromZonedTime(`${istDateString(d)}T00:00:00`, IST);
}

/** Relative label: "Today", "Yesterday", "3 days ago", else the date. */
export function formatRelativeDay(d: DateLike, now: DateLike = new Date()): string {
  const diff = differenceInCalendarDays(toZonedTime(toDate(now), IST), toZonedTime(toDate(d), IST));
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return `${diff} days ago`;
  return formatDate(d);
}

export function addDaysIso(isoDate: string, days: number): string {
  return addDays(new Date(`${isoDate}T00:00:00Z`), days).toISOString().slice(0, 10);
}

export function daysBetweenIso(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
