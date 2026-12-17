// dates.js – Datums-Helfer.
// Alle Tage werden als Text "JJJJ-MM-TT" in LOKALER Zeit gespeichert.
// Wichtig: NICHT toISOString() benutzen – das rechnet in UTC um und liefert
// kurz nach Mitternacht (deutsche Zeit) noch den Vortag.

const pad = (n) => String(n).padStart(2, "0");

/** Date -> "2026-12-17" (lokale Zeit) */
export function toKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "2026-12-17" -> Date um 12:00 Uhr lokal (Mittag = sicher bei Zeitumstellung) */
export function fromKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function todayKey() {
  return toKey(new Date());
}

/** Tage addieren, über den Kalender statt über Millisekunden (robust bei Sommerzeit) */
export function addDays(key, n) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

/** ISO-Wochentag: Montag = 1 ... Sonntag = 7 */
export function isoWeekday(key) {
  const js = fromKey(key).getDay(); // So = 0 ... Sa = 6
  return js === 0 ? 7 : js;
}

/** Montag der Woche, in der der Tag liegt */
export function startOfWeek(key) {
  return addDays(key, 1 - isoWeekday(key));
}

/** Anzahl Tage von a bis b (b - a) */
export function diffDays(a, b) {
  return Math.round((fromKey(b) - fromKey(a)) / 86400000);
}

export function isValidKey(key) {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  return toKey(fromKey(key)) === key; // fängt z. B. "2026-02-31" ab
}

export function isValidTime(t) {
  return typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
}

export const WEEKDAYS_SHORT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

const fmtLong = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long" });
const fmtWeekday = new Intl.DateTimeFormat("de-DE", { weekday: "long" });
const fmtShort = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short" });

export const formatLong = (key) => fmtLong.format(fromKey(key)); // "17. Dezember"
export const formatWeekday = (key) => fmtWeekday.format(fromKey(key)); // "Donnerstag"
export const formatShort = (key) => fmtShort.format(fromKey(key)); // "17. Dez."

/** "heute", "gestern", "morgen" oder das kurze Datum */
export function relativeLabel(key, today = todayKey()) {
  const d = diffDays(today, key);
  if (d === 0) return "Heute";
  if (d === -1) return "Gestern";
  if (d === 1) return "Morgen";
  return formatShort(key);
}

/** Aktuelle Uhrzeit als "HH:MM" */
export function nowTime(date = new Date()) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
