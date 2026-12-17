// logic.js – Die eigentliche App-Logik, ohne Bildschirm-Code.
// Weil hier kein DOM vorkommt, lässt sich alles mit `node --test` prüfen.

import { addDays, isoWeekday, WEEKDAYS_SHORT, formatShort } from "./dates.js";

export const isRecurring = (task) => task.repeat === "daily" || task.repeat === "weekly";

/** Unter welchem Schlüssel steht der Erledigt-Status? Routinen pro Tag, Einmaliges nur einmal. */
export const logKey = (task, day) => (isRecurring(task) ? day : "once");

export function getEntry(state, task, day) {
  return state.log[task.id]?.[logKey(task, day)] ?? null;
}

export function isDone(state, task, day) {
  return getEntry(state, task, day)?.done === true;
}

/** Tag ("JJJJ-MM-TT"), an dem eine einmalige Aufgabe abgehakt wurde */
function doneDayOfOnce(state, task) {
  const e = state.log[task.id]?.once;
  if (!e?.done || !e.at) return null;
  const d = new Date(e.at);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Ist eine Routine an diesem Tag dran? */
export function isScheduled(task, day) {
  if (!isRecurring(task)) return false;
  if (day < task.start) return false; // Textvergleich klappt bei "JJJJ-MM-TT"
  if (task.end && day >= task.end) return false;
  if (task.repeat === "daily") return true;
  return task.days.includes(isoWeekday(day));
}

/**
 * In welchem Abschnitt erscheint die Aufgabe an diesem Tag? null = gar nicht.
 *  routine  – täglich / bestimmte Wochentage
 *  task     – einmalig mit Datum an genau diesem Tag
 *  overdue  – einmalig, Datum vorbei, noch offen (nur in der Heute-Ansicht)
 *  inbox    – einmalig ohne Datum, bleibt jeden Tag stehen, bis erledigt
 */
export function sectionFor(state, task, day, today) {
  if (isRecurring(task)) return isScheduled(task, day) ? "routine" : null;

  if (task.date === day) return "task";
  if (day !== today) return null;

  // Heute: Liegengebliebenes und Datumsloses mitnehmen.
  // Erledigt bleibt es bis Mitternacht sichtbar (unter "Erledigt").
  const open = !isDone(state, task, day);
  const doneToday = doneDayOfOnce(state, task) === today;
  if (task.date === null) return open || doneToday ? "inbox" : null;
  if (task.date < today) return open || doneToday ? "overdue" : null;
  return null;
}

export const SECTION_ORDER = { overdue: 0, routine: 1, task: 2, inbox: 3 };

/** Alle Einträge eines Tages, sortiert: offen vor erledigt, dann Abschnitt, Priorität, Uhrzeit, Titel */
export function dayItems(state, day, today) {
  const items = [];
  for (const task of state.tasks) {
    const section = sectionFor(state, task, day, today);
    if (section) items.push({ task, section, done: isDone(state, task, day) });
  }
  items.sort(
    (a, b) =>
      a.done - b.done ||
      SECTION_ORDER[a.section] - SECTION_ORDER[b.section] ||
      b.task.prio - a.task.prio ||
      (a.task.time ?? "99:99").localeCompare(b.task.time ?? "99:99") ||
      a.task.title.localeCompare(b.task.title, "de"),
  );
  return items;
}

export function dayStats(state, day, today) {
  const items = dayItems(state, day, today);
  return { total: items.length, done: items.filter((i) => i.done).length };
}

// ---------- Abhaken ----------

function entryFor(state, task, day) {
  const key = logKey(task, day);
  state.log[task.id] ??= {};
  state.log[task.id][key] ??= { done: false, at: null, sub: [] };
  return state.log[task.id][key];
}

export function setDone(state, task, day, done, now = Date.now()) {
  const e = entryFor(state, task, day);
  e.done = done;
  e.at = done ? now : null;
}

/** Unteraufgabe umschalten. Ist danach alles abgehakt, gilt die Aufgabe als erledigt. */
export function toggleSub(state, task, day, subId, now = Date.now()) {
  const e = entryFor(state, task, day);
  const has = e.sub.includes(subId);
  e.sub = has ? e.sub.filter((s) => s !== subId) : [...e.sub, subId];
  const all = task.subtasks.length > 0 && task.subtasks.every((s) => e.sub.includes(s.id));
  if (all && !e.done) setDone(state, task, day, true, now);
  if (!all && e.done && has) setDone(state, task, day, false, now);
  return { autoDone: all };
}

export function subProgress(state, task, day) {
  const e = getEntry(state, task, day);
  const done = task.subtasks.filter((s) => e?.sub.includes(s.id)).length;
  return { done, total: task.subtasks.length };
}

// ---------- Serien (Streaks) ----------

const MAX_LOOKBACK = 3650; // 10 Jahre reichen

/**
 * Aktuelle Serie: wie viele geplante Tage am Stück erledigt?
 * Heute zählt mit, sobald es abgehakt ist – ist heute noch offen, bricht die Serie NICHT.
 */
export function currentStreak(state, task, today) {
  if (!isRecurring(task)) return 0;
  let day = today;
  if (task.end && day >= task.end) day = addDays(task.end, -1);
  if (isScheduled(task, day) && !isDone(state, task, day) && day === today) day = addDays(day, -1);

  let count = 0;
  for (let i = 0; i < MAX_LOOKBACK && day >= task.start; i++, day = addDays(day, -1)) {
    if (!isScheduled(task, day)) continue;
    if (!isDone(state, task, day)) break;
    count++;
  }
  return count;
}

export function bestStreak(state, task, today) {
  if (!isRecurring(task)) return 0;
  let best = 0;
  let run = 0;
  let day = task.start;
  const last = task.end && task.end <= today ? addDays(task.end, -1) : today;
  for (let i = 0; i < MAX_LOOKBACK && day <= last; i++, day = addDays(day, 1)) {
    if (!isScheduled(task, day)) continue;
    if (isDone(state, task, day)) best = Math.max(best, ++run);
    else if (day !== today) run = 0;
  }
  return best;
}

/** Quote der letzten n Tage (bis einschließlich heute, offenes Heute zählt nicht als verpasst) */
export function completionRate(state, task, today, n = 30) {
  let planned = 0;
  let done = 0;
  for (let i = 0; i < n; i++) {
    const day = addDays(today, -i);
    if (!isScheduled(task, day)) continue;
    const d = isDone(state, task, day);
    if (day === today && !d) continue;
    planned++;
    if (d) done++;
  }
  return { planned, done, rate: planned ? done / planned : null };
}

// ---------- Texte ----------

export function repeatLabel(task) {
  if (task.repeat === "daily") return "Täglich";
  if (task.repeat === "weekly") {
    if (task.days.length === 5 && task.days.every((d) => d <= 5)) return "Werktags";
    if (task.days.length === 2 && task.days[0] === 6 && task.days[1] === 7) return "Am Wochenende";
    return task.days.map((d) => WEEKDAYS_SHORT[d - 1]).join(", ");
  }
  return task.date ? `Einmalig am ${formatShort(task.date)}` : "Einmalig, ohne Datum";
}

// ---------- Erinnerungen ----------

const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * Welche Aufgaben sind jetzt fällig und wurden heute noch nicht gemeldet?
 * Nur innerhalb von windowMin Minuten nach der Uhrzeit – wer die App erst
 * nachmittags öffnet, bekommt keine Meldung mehr für 07:00 (die Zeile ist dann rot markiert).
 */
export function dueReminders(state, today, nowHHMM, windowMin = 90) {
  const now = toMin(nowHHMM);
  return dayItems(state, today, today)
    .filter(({ task, done }) => {
      if (done || !task.time || state.settings.notified[task.id] === today) return false;
      const diff = now - toMin(task.time);
      return diff >= 0 && diff <= windowMin;
    })
    .map(({ task }) => task);
}
