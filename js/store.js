// store.js – Laden, Prüfen und Speichern der Daten.
// Alles liegt im localStorage des iPhones (nur auf diesem Gerät, kein Server).
// Für ein Backup gibt es Export/Import als JSON-Datei.

import { isValidKey, isValidTime, todayKey } from "./dates.js";

export const STORAGE_KEY = "tagwerk.v1";
export const SCHEMA_VERSION = 1;

// Tintenfarben für Kategorien
export const CAT_COLORS = ["#2340C8", "#D23A3A", "#1E8E5A", "#7A3FC0", "#0E7C86", "#C96A14", "#6B7280"];

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID().slice(0, 12);
  return Math.random().toString(36).slice(2, 14);
}

export function defaultState() {
  return {
    version: SCHEMA_VERSION,
    tasks: [],
    // log[taskId][schlüssel] = { done, at, sub: [unteraufgaben-ids] }
    // schlüssel = Datum "JJJJ-MM-TT" bei Routinen, "once" bei einmaligen Aufgaben
    log: {},
    cats: [
      { id: "haushalt", name: "Haushalt", color: CAT_COLORS[0] },
      { id: "gesundheit", name: "Gesundheit", color: CAT_COLORS[2] },
      { id: "schule", name: "Schule", color: CAT_COLORS[3] },
      { id: "projekte", name: "Projekte", color: CAT_COLORS[4] },
      { id: "sport", name: "Sport", color: CAT_COLORS[5] },
    ],
    // focus[datum] = { min: Minuten, n: Anzahl Fokus-Runden }
    focus: {},
    settings: {
      theme: "system",
      focusMin: 25,
      shortMin: 5,
      longMin: 15,
      longEvery: 4,
      notified: {}, // taskId -> Datum der letzten Erinnerung (damit nicht doppelt)
    },
  };
}

// ---------- Prüfen (Validierung) ----------
// Alles, was aus dem Speicher oder einer importierten Datei kommt, ist erst
// mal "fremd": Wir übernehmen nur Felder mit gültigem Typ und kürzen Texte.

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v, min, max, def) => (Number.isInteger(v) && v >= min && v <= max ? v : def);
const safeId = (v) => (typeof v === "string" && /^[\w-]{1,40}$/.test(v) ? v : null);

function cleanTask(t) {
  if (!t || typeof t !== "object") return null;
  const id = safeId(t.id);
  const title = str(t.title, 120).trim();
  if (!id || !title) return null;
  const repeat = ["daily", "weekly", "once"].includes(t.repeat) ? t.repeat : "once";
  let days = Array.isArray(t.days) ? [...new Set(t.days.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort() : [];
  if (repeat === "weekly" && days.length === 0) days = [1];
  return {
    id,
    title,
    note: str(t.note, 1000),
    repeat,
    days: repeat === "weekly" ? days : [],
    date: repeat === "once" && isValidKey(t.date) ? t.date : null,
    time: isValidTime(t.time) ? t.time : null,
    prio: int(t.prio, 0, 3, 0),
    cat: safeId(t.cat),
    subtasks: (Array.isArray(t.subtasks) ? t.subtasks : [])
      .slice(0, 30)
      .map((s) => ({ id: safeId(s?.id), title: str(s?.title, 120).trim() }))
      .filter((s) => s.id && s.title),
    start: isValidKey(t.start) ? t.start : todayKey(),
    end: isValidKey(t.end) ? t.end : null,
    created: Number.isFinite(t.created) ? t.created : Date.now(),
  };
}

export function cleanState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;

  const tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).slice(0, 1000).map(cleanTask).filter(Boolean);
  const ids = new Set(tasks.map((t) => t.id));

  const log = {};
  if (raw.log && typeof raw.log === "object") {
    for (const [tid, entries] of Object.entries(raw.log)) {
      if (!ids.has(tid) || !entries || typeof entries !== "object") continue;
      log[tid] = {};
      for (const [k, e] of Object.entries(entries)) {
        if (!(k === "once" || isValidKey(k)) || !e || typeof e !== "object") continue;
        log[tid][k] = {
          done: e.done === true,
          at: Number.isFinite(e.at) ? e.at : null,
          sub: Array.isArray(e.sub) ? e.sub.map(safeId).filter(Boolean).slice(0, 30) : [],
        };
      }
    }
  }

  let cats = (Array.isArray(raw.cats) ? raw.cats : base.cats)
    .slice(0, 20)
    .map((c) => ({
      id: safeId(c?.id),
      name: str(c?.name, 30).trim(),
      color: CAT_COLORS.includes(c?.color) ? c.color : CAT_COLORS[0],
    }))
    .filter((c) => c.id && c.name);

  const focus = {};
  if (raw.focus && typeof raw.focus === "object") {
    for (const [k, v] of Object.entries(raw.focus)) {
      if (isValidKey(k) && v && typeof v === "object") {
        focus[k] = { min: int(v.min, 0, 1440, 0), n: int(v.n, 0, 200, 0) };
      }
    }
  }

  const s = raw.settings || {};
  const settings = {
    theme: ["system", "light", "dark"].includes(s.theme) ? s.theme : "system",
    focusMin: int(s.focusMin, 1, 180, 25),
    shortMin: int(s.shortMin, 1, 60, 5),
    longMin: int(s.longMin, 1, 90, 15),
    longEvery: int(s.longEvery, 2, 10, 4),
    notified: {},
  };
  if (s.notified && typeof s.notified === "object") {
    for (const [k, v] of Object.entries(s.notified)) if (ids.has(k) && isValidKey(v)) settings.notified[k] = v;
  }

  // Kategorien, die von Aufgaben benutzt werden, aber fehlen -> Verweis entfernen
  const catIds = new Set(cats.map((c) => c.id));
  for (const t of tasks) if (t.cat && !catIds.has(t.cat)) t.cat = null;

  return { version: SCHEMA_VERSION, tasks, log, cats, focus, settings };
}

// ---------- Speicher ----------

export function load(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { state: defaultState(), fresh: true };
    return { state: cleanState(JSON.parse(raw)), fresh: false };
  } catch (err) {
    console.warn("Konnte gespeicherte Daten nicht lesen", err);
    return { state: defaultState(), fresh: true, error: true };
  }
}

export function save(state, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("Speichern fehlgeschlagen", err);
    return false;
  }
}

/** Beispiel-Aufgaben für den ersten Start */
export function sampleTasks(today) {
  const mk = (title, extra) => ({
    id: uid(),
    title,
    note: "",
    repeat: "daily",
    days: [],
    date: null,
    time: null,
    prio: 0,
    cat: null,
    subtasks: [],
    start: today,
    end: null,
    created: Date.now(),
    ...extra,
  });
  return [
    mk("Bett machen", { time: "07:00", cat: "haushalt" }),
    mk("2 Liter Wasser trinken", { cat: "gesundheit" }),
    mk("30 Minuten Python", {
      repeat: "weekly",
      days: [1, 3, 5],
      cat: "projekte",
      prio: 2,
      subtasks: [
        { id: uid(), title: "Übung aussuchen" },
        { id: uid(), title: "Code schreiben" },
        { id: uid(), title: "Kurz notieren, was ich gelernt habe" },
      ],
    }),
    mk("Training", { repeat: "weekly", days: [2, 4, 6], cat: "sport", time: "18:00" }),
    mk("Lernzettel für die Klausur fertig machen", { repeat: "once", date: today, prio: 3, cat: "schule" }),
  ];
}
