// reminders.js – Erinnerungen.
// Eine PWA auf dem iPhone kann ohne eigenen Push-Server nichts melden, wenn sie zu ist.
// Darum zwei Wege:
//  1. App offen: Mitteilung bzw. Hinweis zur eingestellten Uhrzeit.
//  2. Zuverlässig: Aufgabe als Kalender-Termin mit Wecker exportieren (.ics-Datei).

const BYDAY = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

/** Text für .ics escapen (RFC 5545): Backslash, Semikolon, Komma, Zeilenumbruch */
export function icsEscape(text) {
  return String(text)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Lange Zeilen nach 75 Bytes umbrechen (Pflicht im .ics-Format) */
function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = "";
  let curLen = 0;
  for (const ch of line) {
    const len = new TextEncoder().encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // Folgezeilen beginnen mit einem Leerzeichen
    if (curLen + len > limit) {
      out.push(cur);
      cur = "";
      curLen = 0;
    }
    cur += ch;
    curLen += len;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const compact = (key) => key.replaceAll("-", "");

function addMinutes(time, min) {
  const [h, m] = time.split(":").map(Number);
  const total = Math.min(h * 60 + m + min, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}${String(total % 60).padStart(2, "0")}00`;
}

/** Kann diese Aufgabe in den Kalender? Braucht Uhrzeit, bei Einmaligem auch ein Datum. */
export function canExport(task) {
  if (!task.time) return false;
  if (task.repeat === "once") return !!task.date;
  return true;
}

/**
 * Baut eine .ics-Datei. Zeiten ohne "Z" = "schwebende" Ortszeit,
 * der Kalender nimmt also die Zeitzone des iPhones.
 */
export function buildICS(tasks, today, stamp = new Date()) {
  const dtstamp = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tagwerk//DE", "CALSCALE:GREGORIAN"];

  for (const task of tasks.filter(canExport)) {
    const startDay = task.repeat === "once" ? task.date : task.start > today ? task.start : today;
    const hhmmss = task.time.replace(":", "") + "00";
    lines.push(
      "BEGIN:VEVENT",
      `UID:${task.id}@tagwerk`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${compact(startDay)}T${hhmmss}`,
      `DTEND:${compact(startDay)}T${addMinutes(task.time, 15)}`,
      `SUMMARY:${icsEscape(task.title)}`,
    );
    if (task.note) lines.push(`DESCRIPTION:${icsEscape(task.note)}`);

    if (task.repeat === "daily" || task.repeat === "weekly") {
      let rule = task.repeat === "daily" ? "FREQ=DAILY" : `FREQ=WEEKLY;BYDAY=${task.days.map((d) => BYDAY[d - 1]).join(",")}`;
      if (task.end) rule += `;UNTIL=${compact(task.end)}T000000`;
      lines.push(`RRULE:${rule}`);
    }
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(task.title)}`, "TRIGGER:-PT0M", "END:VALARM", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/**
 * Datei an das iPhone übergeben (für .ics und Backups):
 *  - zuerst über das Teilen-Menü (z. B. "In Dateien sichern")
 *  - sonst als Download
 * Eine .ics-Datei in der Dateien-App antippen -> "Alle hinzufügen" -> landet im Kalender.
 */
export async function shareFile(content, filename, type) {
  const file = new File([content], filename, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return "shared";
    } catch (err) {
      if (err?.name === "AbortError") return "aborted";
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return "downloaded";
}

// ---------- Mitteilungen ----------

export const notificationsSupported = () => "Notification" in globalThis && "serviceWorker" in navigator;

export async function requestNotifications() {
  if (!notificationsSupported()) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return "denied";
  }
}

/** Mitteilung zeigen – auf dem iPhone nur in der installierten App (ab iOS 16.4) */
export async function notify(title, body, tag) {
  if (!notificationsSupported() || Notification.permission !== "granted") return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(title, { body, tag, icon: "icons/icon-192.png", badge: "icons/icon-192.png" });
    return true;
  } catch {
    return false;
  }
}
