import { t } from "@/lib/i18n";
/** Calendar dates are plain `YYYY-MM-DD` strings. `new Date("2026-12-20")` is
 * UTC midnight, which is the previous day west of Greenwich, so every date
 * goes through these helpers. */

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Local midnight for `YYYY-MM-DD`; full timestamps pass through. */
export function parseLocalDate(value: string): Date {
  const match = DATE_ONLY.exec(value);
  if (!match) return new Date(value);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function toDateString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Whole calendar days from `now` to `value`; negative in the past. */
export function daysUntil(value: string, now = new Date()): number {
  const target = parseLocalDate(value);
  const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((utc(target) - utc(now)) / 86_400_000);
}

export function formatDate(
  value: string | null,
  locale = "es-CO",
  options: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", year: "numeric" },
): string {
  if (!value) return t("Sin fecha");
  return new Intl.DateTimeFormat(locale, options).format(parseLocalDate(value));
}

export function relativeDays(days: number): string {
  if (days === 0) return t("Hoy");
  if (days === 1) return t("Mañana");
  if (days === -1) return t("Ayer");
  return days < 0 ? t("Hace {0} días", -days) : t("En {0} días", days);
}
