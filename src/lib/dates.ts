import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const DEFAULT_TZ = "Asia/Kolkata";

/** "Sat, 14 Feb 2027" */
export function formatDate(value: string | Date | null | undefined, tz = DEFAULT_TZ, pattern = "EEE, d MMM yyyy") {
  if (!value) return "";
  const date = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  return formatInTimeZone(date, typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? "UTC" : tz, pattern);
}

/** "7:30 pm" */
export function formatTime(value: string | Date | null | undefined, tz = DEFAULT_TZ) {
  if (!value) return "";
  return formatInTimeZone(new Date(value), tz, "h:mm a").toLowerCase();
}

/** "Sat, 14 Feb · 7:30 pm" */
export function formatDateTime(value: string | Date | null | undefined, tz = DEFAULT_TZ) {
  if (!value) return "";
  return `${formatInTimeZone(new Date(value), tz, "EEE, d MMM")} · ${formatTime(value, tz)}`;
}

/** 14:00:00 → "2:00 pm" */
export function formatClock(value: string | null | undefined) {
  if (!value) return "";
  const [h, m] = value.split(":").map(Number);
  const suffix = h! >= 12 ? "pm" : "am";
  const hour = h! % 12 === 0 ? 12 : h! % 12;
  return `${hour}:${String(m ?? 0).padStart(2, "0")} ${suffix}`;
}

/** "14–16 February 2027" style range for invitation copy */
export function formatDateRange(start: string | null, end: string | null) {
  if (!start) return "";
  const s = new Date(`${start}T12:00:00Z`);
  if (!end || end === start) return formatInTimeZone(s, "UTC", "d MMMM yyyy");
  const e = new Date(`${end}T12:00:00Z`);
  const sameMonth = s.getUTCMonth() === e.getUTCMonth() && s.getUTCFullYear() === e.getUTCFullYear();
  if (sameMonth) return `${formatInTimeZone(s, "UTC", "d")}–${formatInTimeZone(e, "UTC", "d MMMM yyyy")}`;
  return `${formatInTimeZone(s, "UTC", "d MMM")} – ${formatInTimeZone(e, "UTC", "d MMM yyyy")}`;
}

/** Value for <input type="datetime-local"> in the wedding timezone. */
export function toDateTimeLocal(value: string | null | undefined, tz = DEFAULT_TZ) {
  if (!value) return "";
  return formatInTimeZone(new Date(value), tz, "yyyy-MM-dd'T'HH:mm");
}

/** Parses a datetime-local value entered in the wedding timezone to ISO UTC. */
export function fromDateTimeLocal(value: string | null | undefined, tz = DEFAULT_TZ): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const date = fromZonedTime(value, tz);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** yyyy-MM-dd of a timestamp in the wedding timezone (for grouping by day). */
export function dayKey(value: string | Date, tz = DEFAULT_TZ) {
  return formatInTimeZone(new Date(value), tz, "yyyy-MM-dd");
}

export function relativeTime(value: string | Date) {
  const diff = Date.now() - new Date(value).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return formatDate(value);
}

/** Current time for server components (rendered once per request, so this is safe there). */
export function requestTime() {
  return Date.now();
}
