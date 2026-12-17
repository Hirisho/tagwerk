// Tests für die Logik. Starten mit:  npm test   (oder: TZ=Europe/Berlin node --test tests/*.test.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";

import { toKey, fromKey, addDays, isoWeekday, isValidKey, diffDays } from "../js/dates.js";
import { cleanState, defaultState } from "../js/store.js";
import {
  isScheduled, sectionFor, dayItems, setDone, toggleSub, isDone, currentStreak, bestStreak,
  completionRate, dueReminders, repeatLabel,
} from "../js/logic.js";
import { buildICS, icsEscape } from "../js/reminders.js";

const TODAY = "2026-12-17"; // Donnerstag

function task(extra) {
  return {
    id: extra.id ?? "t1",
    title: "Bett machen",
    note: "",
    repeat: "daily",
    days: [],
    date: null,
    time: null,
    prio: 0,
    cat: null,
    subtasks: [],
    start: "2026-12-01",
    end: null,
    created: 0,
    ...extra,
  };
}

function stateWith(...tasks) {
  const s = defaultState();
  s.tasks = tasks;
  return s;
}

const atNoon = (key) => fromKey(key).getTime();

test("Datum: lokale Schlüssel, Wochentage, Zeitumstellung", () => {
  assert.equal(toKey(new Date(2026, 11, 17, 0, 30)), "2026-12-17"); // kurz nach Mitternacht
  assert.equal(isoWeekday("2026-12-17"), 4);
  assert.equal(isoWeekday("2026-12-20"), 7);
  assert.equal(addDays("2026-03-28", 1), "2026-03-29"); // Sommerzeit-Wechsel
  assert.equal(addDays("2026-03-29", 1), "2026-03-30");
  assert.equal(addDays("2026-10-25", 1), "2026-10-26"); // Winterzeit-Wechsel
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(diffDays("2026-12-01", TODAY), 16);
  assert.equal(isValidKey("2026-02-31"), false);
  assert.equal(isValidKey("2026-02-28"), true);
});

test("Planung: täglich, Wochentage, Start und Ende", () => {
  const daily = task({});
  const weekly = task({ repeat: "weekly", days: [1, 3, 5] });
  assert.equal(isScheduled(daily, TODAY), true);
  assert.equal(isScheduled(daily, "2026-11-30"), false); // vor dem Start
  assert.equal(isScheduled(weekly, "2026-12-16"), true); // Mi
  assert.equal(isScheduled(weekly, TODAY), false); // Do
  const ended = task({ end: TODAY });
  assert.equal(isScheduled(ended, "2026-12-16"), true);
  assert.equal(isScheduled(ended, TODAY), false);
});

test("Einmalige Aufgaben: Datum, liegengeblieben, ohne Datum", () => {
  const onDate = task({ id: "a", repeat: "once", date: TODAY });
  const late = task({ id: "b", repeat: "once", date: "2026-12-15" });
  const inbox = task({ id: "c", repeat: "once", date: null });
  const s = stateWith(onDate, late, inbox);

  assert.equal(sectionFor(s, onDate, TODAY, TODAY), "task");
  assert.equal(sectionFor(s, late, TODAY, TODAY), "overdue");
  assert.equal(sectionFor(s, late, "2026-12-15", TODAY), "task"); // am eigenen Tag
  assert.equal(sectionFor(s, late, "2026-12-16", TODAY), null);
  assert.equal(sectionFor(s, inbox, TODAY, TODAY), "inbox");
  assert.equal(sectionFor(s, inbox, "2026-12-18", TODAY), null);

  // heute erledigt -> bleibt heute unter "Erledigt" sichtbar
  setDone(s, late, TODAY, true, atNoon(TODAY));
  assert.equal(sectionFor(s, late, TODAY, TODAY), "overdue");
  assert.equal(isDone(s, late, TODAY), true);
  // gestern erledigt -> taucht heute nicht mehr auf
  setDone(s, inbox, TODAY, true, atNoon("2026-12-16"));
  assert.equal(sectionFor(s, inbox, TODAY, TODAY), null);
});

test("Sortierung: offen vor erledigt, dann Priorität", () => {
  const a = task({ id: "a", title: "A", prio: 0 });
  const b = task({ id: "b", title: "B", prio: 3 });
  const c = task({ id: "c", title: "C", prio: 1 });
  const s = stateWith(a, b, c);
  setDone(s, b, TODAY, true);
  assert.deepEqual(dayItems(s, TODAY, TODAY).map((i) => i.task.id), ["c", "a", "b"]);
});

test("Serien: offenes Heute bricht nicht, Lücke bricht", () => {
  const t = task({});
  const s = stateWith(t);
  for (const d of ["2026-12-14", "2026-12-15", "2026-12-16"]) setDone(s, t, d, true);
  assert.equal(currentStreak(s, t, TODAY), 3);
  setDone(s, t, TODAY, true);
  assert.equal(currentStreak(s, t, TODAY), 4);
  setDone(s, t, "2026-12-15", false);
  assert.equal(currentStreak(s, t, TODAY), 2);
  assert.equal(bestStreak(s, t, TODAY), 2);
});

test("Serien bei Wochentagen überspringen freie Tage", () => {
  const t = task({ repeat: "weekly", days: [1, 3, 5] }); // Mo Mi Fr
  const s = stateWith(t);
  for (const d of ["2026-12-07", "2026-12-09", "2026-12-11", "2026-12-14", "2026-12-16"]) setDone(s, t, d, true);
  assert.equal(currentStreak(s, t, TODAY), 5);
  const r = completionRate(s, t, TODAY, 30);
  assert.equal(r.planned, 7); // ab Start 01.12. (Di): 2., 4., 7., 9., 11., 14., 16. Dez.
  assert.equal(r.done, 5);
});

test("Unteraufgaben haken die Aufgabe automatisch ab und wieder auf", () => {
  const t = task({ subtasks: [{ id: "s1", title: "Kissen" }, { id: "s2", title: "Decke" }] });
  const s = stateWith(t);
  toggleSub(s, t, TODAY, "s1");
  assert.equal(isDone(s, t, TODAY), false);
  toggleSub(s, t, TODAY, "s2");
  assert.equal(isDone(s, t, TODAY), true);
  toggleSub(s, t, TODAY, "s2");
  assert.equal(isDone(s, t, TODAY), false);
});

test("Erinnerungen: fällig, nur einmal pro Tag", () => {
  const t = task({ time: "07:00" });
  const later = task({ id: "t2", time: "20:00" });
  const s = stateWith(t, later);
  assert.deepEqual(dueReminders(s, TODAY, "06:59").map((x) => x.id), []);
  assert.deepEqual(dueReminders(s, TODAY, "07:00").map((x) => x.id), ["t1"]);
  assert.deepEqual(dueReminders(s, TODAY, "14:00").map((x) => x.id), []); // zu spät, keine Meldung mehr
  s.settings.notified.t1 = TODAY;
  assert.deepEqual(dueReminders(s, TODAY, "08:00").map((x) => x.id), []);
});

test("Import-Prüfung wirft Müll raus", () => {
  const raw = {
    tasks: [
      { id: "ok", title: "  <img src=x onerror=alert(1)>  ", repeat: "weekly", days: [9, 2, 2, "x"], time: "25:00", prio: 7, start: "kaputt" },
      { id: "../böse", title: "Pfad" },
      { id: "leer", title: "   " },
    ],
    log: { ok: { "2026-12-01": { done: true, at: 1, sub: ["a", "<b>"] }, quatsch: { done: true } }, fremd: {} },
    settings: { theme: "pink", focusMin: 9999 },
  };
  const s = cleanState(raw);
  assert.equal(s.tasks.length, 1);
  const t = s.tasks[0];
  assert.equal(t.title, "<img src=x onerror=alert(1)>"); // bleibt Text, wird nur per textContent gezeigt
  assert.deepEqual(t.days, [2]);
  assert.equal(t.time, null);
  assert.equal(t.prio, 0);
  assert.equal(isValidKey(t.start), true);
  assert.deepEqual(Object.keys(s.log), ["ok"]);
  assert.deepEqual(Object.keys(s.log.ok), ["2026-12-01"]);
  assert.deepEqual(s.log.ok["2026-12-01"].sub, ["a"]);
  assert.equal(s.settings.theme, "system");
  assert.equal(s.settings.focusMin, 25);
});

test("Kalender-Datei (.ics): Serie, Escaping, Zeilenlänge", () => {
  const t = task({ id: "x1", title: "Lesen, Lernen; Wiederholen", time: "18:30", repeat: "weekly", days: [1, 3], note: "Zeile 1\nZeile 2" });
  const long = task({ id: "x2", title: "Ä".repeat(60), time: "07:00" });
  const ics = buildICS([t, long, task({ id: "x3", time: null })], TODAY, new Date(Date.UTC(2026, 11, 17, 12)));
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=MO,WE\r\n/);
  assert.match(ics, /DTSTART:20261217T183000\r\n/);
  assert.match(ics, /SUMMARY:Lesen\\, Lernen\\; Wiederholen/);
  assert.match(ics, /TRIGGER:-PT0M/);
  assert.ok(!ics.includes("x3@tagwerk"), "ohne Uhrzeit kein Termin");
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, `zu lang: ${line}`);
  assert.equal(icsEscape("a\\b"), "a\\\\b");
  assert.equal(repeatLabel(t), "Mo, Mi");
});
