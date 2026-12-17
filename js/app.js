// app.js – Bildschirm, Bedienung und Zusammenspiel der Module.
// Sicherheitsregel in dieser Datei: Text vom Nutzer kommt NUR über textContent ins
// HTML (Helfer h() mit "text"). innerHTML wird ausschließlich für feste Icons aus
// diesem Code benutzt. So kann ein Aufgabentitel wie <img onerror=...> nichts ausführen (XSS).

import {
  todayKey, addDays, startOfWeek, isoWeekday, formatLong, formatWeekday, formatShort,
  relativeLabel, nowTime, isValidKey, WEEKDAYS_SHORT,
} from "./dates.js";
import { load, save, cleanState, defaultState, uid, sampleTasks, CAT_COLORS } from "./store.js";
import {
  dayItems, dayStats, isRecurring, isDone, setDone, toggleSub, subProgress, currentStreak,
  bestStreak, completionRate, repeatLabel, dueReminders, SECTION_ORDER,
} from "./logic.js";
import { buildICS, canExport, shareFile, notify, requestNotifications, notificationsSupported } from "./reminders.js";
import { FocusTimer, MODES, formatClock } from "./timer.js";

const APP_VERSION = "1.0.0";
const PRIO_NAMES = ["keine", "niedrig", "mittel", "hoch"];
const SECTION_TITLES = { overdue: "Liegengeblieben", routine: "Routinen", task: "Aufgaben", inbox: "Ohne Datum" };

// ---------- Zustand ----------

let { state } = load();
const ui = {
  tab: "heute",
  today: todayKey(),
  day: todayKey(),
  cat: null,
  open: new Set(), // aufgeklappte Aufgaben
  showDone: true,
  fresh: null, // gerade abgehakt -> Haken-Animation
  freshStroke: false, // neuer Strich in der Strichliste
};

function commit() {
  if (!save(state)) toast("Speichern hat nicht geklappt. Ist der Speicher des iPhones voll?");
  render();
}

// ---------- DOM-Helfer ----------

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "html") el.innerHTML = v; // nur feste Icons!
    else if (k === "vars") for (const [n, val] of Object.entries(v)) el.style.setProperty(n, val);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const SVG_NS = "http://www.w3.org/2000/svg";
function s(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

const $ = (sel) => document.querySelector(sel);

const ICON = {
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8 9.5l1.6 1.6L12.5 8M8 15.5l1.6 1.6 2.9-3.1M15 10h1.5M15 16h1.5"/></svg>',
  focus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M9.5 2.5h5M12 2.5V6"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 20V13M10 20V6M15 20v-9M20 20V9M3 20.5h18"/></svg>',
  tick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19.5 6.5"/></svg>',
  tally: '<svg viewBox="0 0 16 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 1.5v9M5.5 1.5v9M9 1.5v9M12.5 1.5v9M0.5 9.5L14.5 2.5"/></svg>',
};

// ---------- Hinweis-Leiste (Toast) ----------

let toastTimer;
function toast(message, action) {
  const el = $("#toast");
  el.replaceChildren(h("span", { text: message }));
  if (action) el.append(h("button", { text: action.label, onclick: () => { hideToast(); action.run(); } }));
  el.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 6000 : 3500);
}
function hideToast() {
  $("#toast").classList.remove("is-visible");
}

// ---------- Darstellung (hell/dunkel) ----------

const darkQuery = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const t = state.settings.theme;
  const dark = t === "dark" || (t === "system" && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", dark ? "#0E1320" : "#F5F7FA"));
}
darkQuery.addEventListener?.("change", applyTheme);

// ---------- Strichliste ----------

function tallySvg(total, done, freshIndex = -1) {
  const GAP = 11;
  const GROUP = 4 * GAP + 20;
  const ROW = 56;
  const H = 40; // Strichhöhe
  const width = Math.min(560, window.innerWidth) - 46 - 20;
  const perRow = Math.max(1, Math.floor(width / GROUP));
  const groups = Math.ceil(total / 5);
  const rows = Math.ceil(groups / perRow);
  const svg = s("svg", { width: Math.min(groups, perRow) * GROUP, height: rows * ROW, role: "img", "aria-label": `${done} von ${total} erledigt` });

  for (let i = 0; i < total; i++) {
    const g = Math.floor(i / 5);
    const inGroup = i % 5;
    const gx = (g % perRow) * GROUP + 8;
    const gy = Math.floor(g / perRow) * ROW + 6;
    const wobble = (((i * 37) % 7) - 3) * 0.45; // leicht schief, wie von Hand
    let d;
    if (inGroup < 4) {
      const x = gx + inGroup * GAP;
      d = `M${x + wobble} ${gy} Q${x - wobble * 0.6} ${gy + H / 2} ${x + wobble * 0.3} ${gy + H}`;
    } else {
      d = `M${gx - 6} ${gy + H * 0.8} Q${gx + 16} ${gy + H * 0.55 + wobble} ${gx + 3 * GAP + 8} ${gy + H * 0.2}`;
    }
    const cls = `stroke ${i < done ? "done" : "open"}${i === freshIndex ? " fresh" : ""}`;
    svg.append(s("path", { d, class: cls }));
  }
  return svg;
}

// ---------- Seiten ----------

function render() {
  applyTheme();
  const view = $("#view");
  view.replaceChildren(
    ui.tab === "heute" ? renderToday() : ui.tab === "fokus" ? renderFocus() : renderStats(),
  );
  document.querySelectorAll(".tab").forEach((t) => {
    if (t.dataset.tab === ui.tab) t.setAttribute("aria-current", "page");
    else t.removeAttribute("aria-current");
  });
  $("#fab").hidden = ui.tab !== "heute";
  // Animations-Merker nur für genau einen Durchlauf
  ui.fresh = null;
  ui.freshStroke = false;
}

const catById = (id) => state.cats.find((c) => c.id === id) || null;

function renderToday() {
  const { today, day } = ui;
  const isToday = day === today;
  const isFuture = day > today;
  if (ui.cat && !catById(ui.cat)) ui.cat = null;

  const all = dayItems(state, day, today);
  const items = ui.cat ? all.filter((i) => i.task.cat === ui.cat) : all;
  const done = items.filter((i) => i.done).length;

  // Kopf
  const rel = relativeLabel(day, today);
  const title = isToday ? formatWeekday(day) : rel === "Gestern" || rel === "Morgen" ? rel : formatWeekday(day);
  const head = h(
    "header",
    { class: "page-head" },
    h(
      "div",
      { class: "head-row" },
      h(
        "div",
        {},
        h("h1", { class: "display", text: title }),
        h("p", { class: "subdisplay", text: formatLong(day) }),
      ),
      h("button", { class: "icon-btn", "aria-label": "Einstellungen", html: ICON.gear, onclick: openSettings }),
    ),
    !isToday ? h("button", { class: "link-btn", text: "Zurück zu heute", onclick: () => { ui.day = today; render(); } }) : null,
    items.length
      ? h(
          "div",
          { class: "tally" },
          tallySvg(items.length, done, ui.freshStroke ? done - 1 : -1),
          h(
            "p",
            { class: "tally-label" },
            isFuture
              ? `${items.length} ${items.length === 1 ? "Punkt" : "Punkte"} geplant`
              : done === items.length
                ? h("strong", { text: "Alles abgehakt." })
                : [h("strong", { text: String(done) }), ` von ${items.length} abgehakt`],
          ),
        )
      : null,
  );

  // Wochenleiste
  const weekStart = startOfWeek(day);
  const week = h(
    "nav",
    { class: "week", "aria-label": "Woche" },
    h("button", { class: "week-nav", "aria-label": "Vorige Woche", text: "‹", onclick: () => { ui.day = addDays(ui.day, -7); render(); } }),
    Array.from({ length: 7 }, (_, i) => {
      const d = addDays(weekStart, i);
      const st = dayStats(state, d, today);
      const p = st.total ? Math.round((st.done / st.total) * 100) : 0;
      return h(
        "button",
        {
          class: `day${d === today ? " is-today" : ""}${d === day ? " is-selected" : ""}`,
          "aria-label": `${formatWeekday(d)}, ${formatLong(d)}${st.total ? `, ${st.done} von ${st.total} erledigt` : ""}`,
          "aria-pressed": String(d === day),
          onclick: () => { ui.day = d; render(); },
        },
        h("span", { class: "day-name", text: WEEKDAYS_SHORT[i] }),
        h("span", { class: "day-num", text: String(Number(d.slice(8))) }),
        h("span", { class: "day-fill" }, h("span", { vars: { "--p": d > today ? "0%" : `${p}%` } })),
      );
    }),
    h("button", { class: "week-nav", "aria-label": "Nächste Woche", text: "›", onclick: () => { ui.day = addDays(ui.day, 7); render(); } }),
  );

  // Kategorie-Filter (nur Kategorien, die an dem Tag vorkommen)
  const usedCats = state.cats.filter((c) => all.some((i) => i.task.cat === c.id));
  const chips =
    usedCats.length > 0
      ? h(
          "div",
          { class: "chips", role: "toolbar", "aria-label": "Nach Kategorie filtern" },
          h("button", { class: "chip", "aria-pressed": String(!ui.cat), text: "Alle", onclick: () => { ui.cat = null; render(); } }),
          usedCats.map((c) =>
            h(
              "button",
              { class: "chip", "aria-pressed": String(ui.cat === c.id), onclick: () => { ui.cat = ui.cat === c.id ? null : c.id; render(); } },
              h("span", { class: "dot", vars: { "--c": c.color } }),
              c.name,
            ),
          ),
        )
      : null;

  // Leere Zustände
  if (state.tasks.length === 0) {
    return h(
      "div",
      {},
      head,
      week,
      h(
        "div",
        { class: "empty" },
        h("p", { class: "display", text: "Noch nichts geplant." }),
        h("p", { text: "Leg deine erste Routine an, zum Beispiel „Bett machen“ jeden Morgen, oder starte mit ein paar Beispielen." }),
        h(
          "div",
          { class: "actions" },
          h("button", { class: "btn primary", text: "Erste Aufgabe anlegen", onclick: () => openEditor(null) }),
          h("button", { class: "btn", text: "Mit Beispielen starten", onclick: addSamples }),
        ),
        !isStandalone() ? h("p", { class: "hint", text: "Tipp: In Safari auf Teilen tippen, dann „Zum Home-Bildschirm“. So läuft Tagwerk wie eine App." }) : null,
      ),
    );
  }

  const list = h("div", { class: "list" });
  const open = items.filter((i) => !i.done);
  const closed = items.filter((i) => i.done);

  const sections = Object.keys(SECTION_ORDER);
  for (const sec of sections) {
    const group = open.filter((i) => i.section === sec);
    if (!group.length) continue;
    list.append(
      h("h2", { class: `section-title${sec === "overdue" ? " is-alert" : ""}`, text: SECTION_TITLES[sec] }),
      h("ul", { class: "rows", role: "list" }, group.map((i) => taskRow(i, day))),
    );
  }
  if (closed.length) {
    list.append(
      h(
        "h2",
        { class: "section-title" },
        h("span", { text: `Erledigt (${closed.length})` }),
        h("button", { text: ui.showDone ? "Ausblenden" : "Zeigen", "aria-expanded": String(ui.showDone), onclick: () => { ui.showDone = !ui.showDone; render(); } }),
      ),
      ui.showDone ? h("ul", { class: "rows", role: "list" }, closed.map((i) => taskRow(i, day))) : null,
    );
  }
  if (!items.length) {
    list.append(h("p", { class: "hint", text: ui.cat ? "In dieser Kategorie steht an dem Tag nichts an." : "An diesem Tag steht nichts an." }));
  }

  return h(
    "div",
    {},
    head,
    week,
    chips,
    list,
    isFuture && items.length ? h("p", { class: "hint", text: "Abhaken geht ab dem jeweiligen Tag." }) : null,
  );
}

function taskRow(item, day) {
  const { task, done, section } = item;
  const future = day > ui.today;
  const isOpen = ui.open.has(task.id);
  const cat = catById(task.cat);
  const sp = subProgress(state, task, day);
  const streak = isRecurring(task) && day === ui.today ? currentStreak(state, task, ui.today) : 0;
  const late = !done && task.time && day === ui.today && task.time <= nowTime();

  const meta = h(
    "span",
    { class: "meta" },
    task.time ? h("span", { class: late ? "is-late" : null, text: late ? `${task.time} fällig` : task.time }) : null,
    task.repeat === "weekly" ? h("span", { text: repeatLabel(task) }) : null,
    section === "overdue" ? h("span", { class: "is-late", text: `seit ${formatShort(task.date)}` }) : null,
    cat ? h("span", {}, h("span", { class: "dot", vars: { "--c": cat.color } }), cat.name) : null,
    sp.total ? h("span", { text: `${sp.done}/${sp.total}` }) : null,
    task.note ? h("span", { text: "Notiz" }) : null,
    streak >= 2 ? h("span", { class: "streak", "aria-label": `${streak} Tage in Folge` }, h("span", { html: ICON.tally }), String(streak)) : null,
  );

  const details = isOpen
    ? h(
        "div",
        { class: "details" },
        task.subtasks.length
          ? h(
              "ul",
              { class: "subs", role: "list" },
              task.subtasks.map((st) => {
                const sDone = !!state.log[task.id]?.[isRecurring(task) ? day : "once"]?.sub.includes(st.id);
                return h(
                  "li",
                  {},
                  h(
                    "button",
                    {
                      class: `sub${sDone ? " is-done" : ""}`,
                      role: "checkbox",
                      "aria-checked": String(sDone),
                      disabled: future,
                      onclick: () => onToggleSub(task, day, st.id),
                    },
                    h("span", { class: "check-box", html: ICON.tick }),
                    h("span", { text: st.title }),
                  ),
                );
              }),
            )
          : null,
        task.note ? h("p", { class: "note", text: task.note }) : null,
        h(
          "div",
          { class: "actions" },
          h("button", { class: "btn", text: "Bearbeiten", onclick: () => openEditor(task) }),
          !done && day === ui.today ? h("button", { class: "btn", text: "Fokus starten", onclick: () => startFocusFor(task) }) : null,
          canExport(task) ? h("button", { class: "btn", text: "In Kalender", onclick: () => exportCalendar([task], task.title) }) : null,
        ),
      )
    : null;

  return h(
    "li",
    { class: `row${done ? " is-done" : ""}${ui.fresh === task.id ? " is-fresh" : ""}` },
    task.prio ? h("span", { class: "prio", "aria-label": `Priorität ${PRIO_NAMES[task.prio]}`, text: "!".repeat(task.prio) }) : null,
    h(
      "button",
      {
        class: "check",
        role: "checkbox",
        "aria-checked": String(done),
        "aria-label": `${task.title} abhaken`,
        disabled: future,
        onclick: () => onToggleTask(task, day),
      },
      h("span", { class: "check-box", html: ICON.tick }),
    ),
    h(
      "button",
      { class: "row-main", "aria-expanded": String(isOpen), onclick: () => { isOpen ? ui.open.delete(task.id) : ui.open.add(task.id); render(); } },
      h("span", { class: "row-title", text: task.title }),
      meta,
    ),
    details,
  );
}

function onToggleTask(task, day) {
  const was = isDone(state, task, day);
  setDone(state, task, day, !was);
  if (!was) {
    ui.fresh = task.id;
    ui.freshStroke = true;
    const st = dayStats(state, day, ui.today);
    if (st.total > 1 && st.done === st.total) setTimeout(() => toast("Alles abgehakt für heute."), 450);
  }
  commit();
}

function onToggleSub(task, day, subId) {
  const wasDone = isDone(state, task, day);
  toggleSub(state, task, day, subId);
  if (!wasDone && isDone(state, task, day)) {
    ui.fresh = task.id;
    ui.freshStroke = true;
    toast("Alle Unteraufgaben erledigt, Aufgabe abgehakt.");
  }
  commit();
}

function addSamples() {
  const samples = sampleTasks(ui.today);
  for (const t of samples) if (t.cat && !catById(t.cat)) t.cat = null;
  state.tasks.push(...samples);
  commit();
  toast(`${samples.length} Beispiele angelegt. Tippe auf einen Punkt für Details.`);
}

// ---------- Aufgabe anlegen / bearbeiten ----------

let sheetCleanup = null;

function openSheet(title, buildBody) {
  closeSheet();
  const root = $("#sheet-root");
  const lastFocus = document.activeElement;
  const body = h("div", { class: "sheet-body" });
  const sheet = h(
    "section",
    { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": title },
    h(
      "div",
      { class: "sheet-head" },
      h("h2", { text: title }),
      h("button", { class: "icon-btn", "aria-label": "Schließen", html: ICON.close, onclick: closeSheet }),
    ),
    body,
  );
  const backdrop = h("div", { class: "backdrop", onclick: closeSheet });
  root.replaceChildren(backdrop, sheet);
  const rerender = () => body.replaceChildren(...[buildBody(rerender)].flat());
  rerender();
  const onKey = (e) => e.key === "Escape" && closeSheet();
  document.addEventListener("keydown", onKey);
  document.body.style.overflow = "hidden";
  sheetCleanup = () => {
    document.removeEventListener("keydown", onKey);
    document.body.style.overflow = "";
    lastFocus?.focus?.();
  };
  return { sheet, body, rerender };
}

function closeSheet() {
  $("#sheet-root").replaceChildren();
  sheetCleanup?.();
  sheetCleanup = null;
}

function openEditor(task) {
  const isNew = !task;
  const defaultDate = ui.day >= ui.today ? ui.day : ui.today;
  const draft = task
    ? {
        title: task.title,
        note: task.note,
        repeat: task.repeat,
        days: [...task.days],
        date: task.date ?? defaultDate,
        noDate: task.repeat === "once" && task.date === null,
        time: task.time ?? "",
        prio: task.prio,
        cat: task.cat,
        subtasks: task.subtasks.map((x) => ({ ...x })),
      }
    : {
        title: "",
        note: "",
        repeat: "daily",
        days: [isoWeekday(defaultDate)],
        date: defaultDate,
        noDate: false,
        time: "",
        prio: 0,
        cat: ui.cat,
        subtasks: [],
      };
  let error = "";

  const seg = (options, current, onPick, label) =>
    h(
      "div",
      { class: "seg", role: "group", "aria-label": label },
      options.map(([value, text, extra]) =>
        h("button", { type: "button", "aria-pressed": String(current === value), onclick: () => onPick(value) }, extra ?? text),
      ),
    );

  const { sheet } = openSheet(isNew ? "Neue Aufgabe" : "Aufgabe bearbeiten", (rerender) => {
    const pick = (fn) => (v) => { fn(v); rerender(); };
    const fields = [];

    fields.push(
      h(
        "label",
        { class: "field" },
        h("span", { class: "visually-hidden", text: "Titel" }),
        h("input", {
          type: "text",
          class: "title-input",
          maxlength: "120",
          placeholder: "Was steht an?",
          value: draft.title,
          enterkeyhint: "done",
          oninput: (e) => { draft.title = e.target.value; },
        }),
        error ? h("p", { class: "error", role: "alert", text: error }) : null,
      ),
    );

    fields.push(
      h(
        "div",
        { class: "field" },
        h("span", { class: "field-label", text: "Wiederholen" }),
        seg(
          [["daily", "Täglich"], ["weekly", "Wochentage"], ["once", "Einmalig"]],
          draft.repeat,
          pick((v) => { draft.repeat = v; }),
          "Wiederholen",
        ),
        draft.repeat === "weekly"
          ? h(
              "div",
              { class: "weekdays", role: "group", "aria-label": "Wochentage" },
              WEEKDAYS_SHORT.map((name, i) =>
                h("button", {
                  type: "button",
                  "aria-pressed": String(draft.days.includes(i + 1)),
                  text: name,
                  onclick: pick(() => {
                    draft.days = draft.days.includes(i + 1) ? draft.days.filter((d) => d !== i + 1) : [...draft.days, i + 1].sort();
                  }),
                }),
              ),
            )
          : null,
        draft.repeat === "once"
          ? [
              h("input", {
                type: "date",
                "aria-label": "Datum",
                value: draft.date,
                disabled: draft.noDate,
                onchange: (e) => { draft.date = e.target.value; },
              }),
              h(
                "label",
                { class: "toggle" },
                h("input", { type: "checkbox", checked: draft.noDate, onchange: pick((e) => { draft.noDate = e.target.checked; }) }),
                "Ohne Datum (bleibt stehen, bis es erledigt ist)",
              ),
            ]
          : null,
      ),
    );

    fields.push(
      h(
        "div",
        { class: "field" },
        h("span", { class: "field-label", text: "Erinnerung" }),
        h(
          "div",
          { class: "inline" },
          h("input", { type: "time", "aria-label": "Uhrzeit", value: draft.time, onchange: (e) => { draft.time = e.target.value; } }),
          draft.time ? h("button", { type: "button", class: "btn", text: "Entfernen", onclick: pick(() => { draft.time = ""; }) }) : null,
        ),
      ),
      h("p", { class: "hint", text: "Meldet sich, solange die App offen ist. Für einen Wecker bei geschlossener App: nach dem Speichern „In Kalender“." }),
    );

    fields.push(
      h(
        "div",
        { class: "field" },
        h("span", { class: "field-label", text: "Priorität" }),
        seg(
          [
            [0, "Keine"],
            [1, "", h("span", {}, h("span", { class: "prio-mark", text: "!" }), " Niedrig")],
            [2, "", h("span", {}, h("span", { class: "prio-mark", text: "!!" }), " Mittel")],
            [3, "", h("span", {}, h("span", { class: "prio-mark", text: "!!!" }), " Hoch")],
          ],
          draft.prio,
          pick((v) => { draft.prio = v; }),
          "Priorität",
        ),
      ),
    );

    fields.push(
      h(
        "div",
        { class: "field" },
        h("span", { class: "field-label", text: "Kategorie" }),
        h(
          "div",
          { class: "chips" },
          h("button", { type: "button", class: "chip", "aria-pressed": String(!draft.cat), text: "Keine", onclick: pick(() => { draft.cat = null; }) }),
          state.cats.map((c) =>
            h(
              "button",
              { type: "button", class: "chip", "aria-pressed": String(draft.cat === c.id), onclick: pick(() => { draft.cat = c.id; }) },
              h("span", { class: "dot", vars: { "--c": c.color } }),
              c.name,
            ),
          ),
        ),
      ),
    );

    const newSub = h("input", { type: "text", maxlength: "120", placeholder: "Unteraufgabe hinzufügen", enterkeyhint: "enter" });
    const addSub = () => {
      const v = newSub.value.trim();
      if (!v || draft.subtasks.length >= 30) return;
      draft.subtasks.push({ id: uid(), title: v });
      rerender();
      sheet.querySelector(".sub-new input")?.focus();
    };
    newSub.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addSub(); } });
    fields.push(
      h(
        "div",
        { class: "field" },
        h("span", { class: "field-label", text: "Unteraufgaben" }),
        draft.subtasks.map((st, idx) =>
          h(
            "div",
            { class: "sub-edit" },
            h("input", { type: "text", maxlength: "120", value: st.title, "aria-label": `Unteraufgabe ${idx + 1}`, oninput: (e) => { st.title = e.target.value; } }),
            h("button", { type: "button", class: "icon-btn", "aria-label": `Unteraufgabe ${idx + 1} entfernen`, html: ICON.close, onclick: pick(() => { draft.subtasks.splice(idx, 1); }) }),
          ),
        ),
        h("div", { class: "sub-edit sub-new" }, newSub, h("button", { type: "button", class: "icon-btn", "aria-label": "Hinzufügen", html: ICON.plus, onclick: addSub })),
      ),
    );

    fields.push(
      h(
        "label",
        { class: "field" },
        h("span", { class: "field-label", text: "Notiz" }),
        h("textarea", { maxlength: "1000", oninput: (e) => { draft.note = e.target.value; } }, draft.note),
      ),
    );

    const actions = h(
      "div",
      { class: "sheet-actions" },
      h("button", { type: "button", class: "btn primary wide", text: "Speichern", onclick: () => {
        const result = saveDraft(task, draft);
        if (result) { error = result; rerender(); sheet.scrollTop = 0; }
      } }),
    );
    if (!isNew) {
      const row = h("div", { class: "inline" });
      if (canExport(task)) row.append(h("button", { type: "button", class: "btn", text: "In Kalender", onclick: () => exportCalendar([task], task.title) }));
      if (isRecurring(task)) {
        const ended = task.end && task.end <= addDays(ui.today, 1);
        row.append(
          h("button", {
            type: "button",
            class: "btn",
            text: ended ? "Wieder aufnehmen" : "Routine beenden",
            onclick: () => (ended ? resumeTask(task) : endTask(task)),
          }),
        );
      }
      row.append(h("button", { type: "button", class: "btn danger", text: "Löschen", onclick: () => deleteTask(task) }));
      actions.append(row);
      if (isRecurring(task)) actions.append(h("p", { class: "hint", text: "Beenden: ab morgen nicht mehr in der Liste, Serie und Statistik bleiben erhalten." }));
    }
    fields.push(actions);
    return fields;
  });

  if (isNew) setTimeout(() => sheet.querySelector(".title-input")?.focus(), 250);
}

/** Prüft den Entwurf und speichert. Gibt einen Fehlertext zurück oder null. */
function saveDraft(task, draft) {
  const title = draft.title.trim();
  if (!title) return "Gib der Aufgabe einen Namen.";
  if (draft.repeat === "weekly" && draft.days.length === 0) return "Wähle mindestens einen Wochentag.";
  if (draft.repeat === "once" && !draft.noDate && !isValidKey(draft.date)) return "Wähle ein Datum oder „Ohne Datum“.";

  const data = {
    title: title.slice(0, 120),
    note: draft.note.trim().slice(0, 1000),
    repeat: draft.repeat,
    days: draft.repeat === "weekly" ? [...draft.days].sort() : [],
    date: draft.repeat === "once" && !draft.noDate ? draft.date : null,
    time: draft.time || null,
    prio: draft.prio,
    cat: draft.cat && catById(draft.cat) ? draft.cat : null,
    subtasks: draft.subtasks.map((x) => ({ id: x.id, title: x.title.trim().slice(0, 120) })).filter((x) => x.title),
  };

  if (!task) {
    state.tasks.push({ id: uid(), ...data, start: ui.today, end: null, created: Date.now() });
    toast("Gespeichert.");
  } else {
    const typeChanged = isRecurring(task) !== isRecurring(data);
    if (typeChanged) {
      delete state.log[task.id]; // alte Haken passen nicht mehr zum neuen Typ
      task.start = ui.today;
    }
    if (task.time !== data.time) delete state.settings.notified[task.id];
    Object.assign(task, data);
    toast("Gespeichert.");
  }
  closeSheet();
  commit();
  return null;
}

function deleteTask(task) {
  if (!confirm(`„${task.title}“ löschen? Haken und Serie dazu gehen verloren.`)) return;
  const index = state.tasks.indexOf(task);
  const log = state.log[task.id];
  state.tasks.splice(index, 1);
  delete state.log[task.id];
  closeSheet();
  commit();
  toast("Gelöscht.", {
    label: "Rückgängig",
    run: () => {
      state.tasks.splice(index, 0, task);
      if (log) state.log[task.id] = log;
      commit();
    },
  });
}

function endTask(task) {
  const before = task.end;
  task.end = addDays(ui.today, 1);
  closeSheet();
  commit();
  toast("Routine beendet.", { label: "Rückgängig", run: () => { task.end = before; commit(); } });
}

function resumeTask(task) {
  task.end = null;
  closeSheet();
  commit();
  toast("Routine läuft wieder.");
}

// ---------- Kalender-Export ----------

function slug(text) {
  return (
    text
      .toLowerCase()
      .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "aufgabe"
  );
}

async function exportCalendar(tasks, name) {
  const exportable = tasks.filter(canExport);
  if (!exportable.length) {
    toast("Dafür braucht die Aufgabe eine Uhrzeit (und bei Einmaligem ein Datum).");
    return;
  }
  const ics = buildICS(exportable, ui.today);
  const result = await shareFile(ics, `tagwerk-${slug(name)}.ics`, "text/calendar");
  if (result === "shared" || result === "downloaded") {
    toast("Kalender-Datei erstellt. In „Dateien“ antippen und „Hinzufügen“ wählen.");
  }
}

// ---------- Fokus ----------

const timer = new FocusTimer({
  getSettings: () => state.settings,
  onChange: () => onTimerChange(),
  onFinish: ({ mode, minutes, taskId }) => {
    if (mode === "focus") {
      const f = (state.focus[ui.today] ??= { min: 0, n: 0 });
      f.min += minutes;
      f.n += 1;
      save(state);
      const task = state.tasks.find((t) => t.id === taskId);
      const canTick = task && !isDone(state, task, ui.today) && dayItems(state, ui.today, ui.today).some((i) => i.task === task);
      if (document.visibilityState !== "visible") notify("Fokus-Runde geschafft", "Zeit für eine Pause.", "tagwerk-timer");
      toast(
        "Fokus-Runde geschafft. Zeit für eine Pause.",
        canTick ? { label: "Abhaken", run: () => { setDone(state, task, ui.today, true); commit(); } } : undefined,
      );
    } else {
      if (document.visibilityState !== "visible") notify("Pause vorbei", "Weiter geht's.", "tagwerk-timer");
      toast("Pause vorbei.");
    }
  },
});

let lastTimerKey = "";
function onTimerChange() {
  if (ui.tab !== "fokus") return;
  const key = `${timer.mode}|${timer.running}|${timer.round}`;
  if (key !== lastTimerKey) {
    lastTimerKey = key;
    render();
    return;
  }
  updateClock();
}

function updateClock() {
  const clock = $("#clock");
  if (!clock) return;
  clock.textContent = formatClock(timer.remaining);
  const fill = $("#ruler-fill");
  if (fill) fill.setAttribute("width", String(300 * (1 - timer.remaining / timer.total)));
}

function startFocusFor(task) {
  if (!timer.running) {
    timer.taskId = task.id;
    if (timer.mode !== "focus") timer.setMode("focus");
    timer.persist();
  }
  ui.tab = "fokus";
  render();
  window.scrollTo(0, 0);
}

function renderFocus() {
  lastTimerKey = `${timer.mode}|${timer.running}|${timer.round}`;
  const st = state.settings;
  const totalMin = Math.round(timer.total / 60000);
  const isBreak = timer.mode !== "focus";
  const todayFocus = state.focus[ui.today];
  const openTasks = dayItems(state, ui.today, ui.today).filter((i) => !i.done);
  if (timer.taskId && !state.tasks.some((t) => t.id === timer.taskId)) timer.taskId = null;

  // Lineal mit einem Strich pro Minute
  const ruler = s("svg", { viewBox: "0 0 300 46", preserveAspectRatio: "none", "aria-hidden": "true" });
  ruler.append(s("rect", { id: "ruler-fill", class: "fill", x: 0, y: 0, height: 10, width: 300 * (1 - timer.remaining / timer.total), rx: 2 }));
  for (let m = 0; m <= totalMin; m++) {
    const x = (m / totalMin) * 299.5 + 0.25;
    const major = m % 5 === 0;
    ruler.append(s("line", { class: `tick${major ? " major" : ""}`, x1: x, x2: x, y1: 14, y2: major ? 40 : 28 }));
  }

  // Runden als Striche
  const rounds = s("svg", { width: st.longEvery * 12, height: 22, "aria-hidden": "true" });
  for (let i = 0; i < st.longEvery; i++) {
    const done = i < timer.round % st.longEvery || (timer.round > 0 && timer.round % st.longEvery === 0 && timer.mode === "long");
    rounds.append(s("path", { d: `M${4 + i * 12} 2 L${5 + i * 12} 20`, class: `stroke ${done ? "done" : "open"}` }));
  }

  return h(
    "div",
    {},
    h(
      "header",
      { class: "page-head" },
      h("h1", { class: "display", text: "Fokus" }),
      h("p", { class: "subdisplay", text: isBreak ? "Kurz durchatmen." : `Runde ${(timer.round % st.longEvery) + 1} von ${st.longEvery}` }),
      h("div", { class: "tally" }, rounds),
    ),
    h(
      "div",
      { class: "modes" },
      h(
        "div",
        { class: "seg", role: "group", "aria-label": "Modus", vars: { flex: "1" } },
        Object.entries(MODES).map(([m, label]) =>
          h("button", { type: "button", "aria-pressed": String(timer.mode === m), disabled: timer.running, text: label, onclick: () => timer.setMode(m) }),
        ),
      ),
    ),
    h("div", { id: "clock", class: `clock${isBreak ? " is-break" : ""}`, role: "timer", "aria-live": "off", text: formatClock(timer.remaining) }),
    h("div", { class: "ruler" }, ruler, h("div", { class: "ruler-labels" }, h("span", { text: "0" }), h("span", { text: `${totalMin} Min.` }))),
    h(
      "div",
      { class: "focus-controls" },
      h("button", {
        class: "btn primary wide",
        text: timer.running ? "Pause" : timer.remaining < timer.total ? "Weiter" : "Start",
        onclick: () => (timer.running ? timer.pause() : timer.start()),
      }),
      h("button", { class: "btn", text: "Zurücksetzen", onclick: () => timer.reset() }),
      h("button", { class: "btn", text: "Überspringen", onclick: () => timer.skip() }),
    ),
    !isBreak
      ? h(
          "label",
          { class: "field" },
          h("span", { class: "field-label", text: "Woran arbeitest du?" }),
          h(
            "select",
            { onchange: (e) => { timer.taskId = e.target.value || null; timer.persist(); } },
            h("option", { value: "", text: "Ohne bestimmte Aufgabe" }),
            openTasks.map((i) => h("option", { value: i.task.id, selected: timer.taskId === i.task.id, text: i.task.title })),
          ),
        )
      : null,
    h(
      "p",
      { class: "focus-today" },
      todayFocus?.n
        ? ["Heute ", h("strong", { text: `${todayFocus.min} Min.` }), ` fokussiert, ${todayFocus.n} ${todayFocus.n === 1 ? "Runde" : "Runden"}.`]
        : "Heute noch keine Fokus-Runde.",
    ),
    h("p", { class: "hint", text: "Bleib in der App, damit der Ton am Ende kommt. Schließt du sie, läuft die Zeit trotzdem weiter und wird beim Öffnen verbucht." }),
  );
}

// ---------- Statistik ----------

function renderStats() {
  const today = ui.today;
  const weekStart = startOfWeek(today);

  let wTotal = 0;
  let wDone = 0;
  let wFocus = 0;
  const bars = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i);
    const future = d > today;
    const st = future ? { total: 0, done: 0 } : dayStats(state, d, today);
    wTotal += st.total;
    wDone += st.done;
    wFocus += state.focus[d]?.min ?? 0;
    const pct = st.total ? (st.done / st.total) * 100 : 0;
    bars.push(
      h(
        "div",
        { class: `bar${d === today ? " is-today" : ""}`, role: "img", "aria-label": `${formatWeekday(d)}: ${future ? "kommt noch" : `${st.done} von ${st.total}`}` },
        h("div", { class: "bar-col" }, h("span", { vars: { "--h": `${pct}%` } })),
        h("span", { text: WEEKDAYS_SHORT[i] }),
      ),
    );
  }

  let perfect = 0;
  for (let i = 0; i < 30; i++) {
    const d = addDays(today, -i);
    const st = dayStats(state, d, today);
    if (st.total > 0 && st.done === st.total) perfect++;
  }

  // 12-Wochen-Karo
  const heatStart = addDays(weekStart, -11 * 7);
  const heat = h("div", { class: "heat", role: "img", "aria-label": "Erledigt pro Tag, letzte 12 Wochen" });
  for (let i = 0; i < 12 * 7; i++) {
    const d = addDays(heatStart, i);
    if (d > today) {
      heat.append(h("span", { class: "heat-cell is-future" }));
      continue;
    }
    const st = dayStats(state, d, today);
    const o = st.total ? Math.max(0.12, st.done / st.total) * (st.done ? 1 : 0) : 0;
    heat.append(h("span", { class: `heat-cell${d === today ? " is-today" : ""}`, title: `${formatShort(d)}: ${st.done}/${st.total}` }, h("span", { vars: { "--o": String(o) } })));
  }

  const routines = state.tasks.filter((t) => isRecurring(t) && !(t.end && t.end <= today));
  const ended = state.tasks.filter((t) => isRecurring(t) && t.end && t.end <= today);
  const habitRow = (t) => {
    const cur = currentStreak(state, t, today);
    const best = bestStreak(state, t, today);
    const r = completionRate(state, t, today, 30);
    return h(
      "button",
      { class: "habit", onclick: () => openEditor(t) },
      h("span", { class: "habit-title", text: t.title }),
      h("span", { class: "habit-streak" }, String(cur), h("small", { text: cur === 1 ? "Tag in Folge" : "in Folge" })),
      h("span", { class: "habit-meta", text: `${repeatLabel(t)}, Rekord ${best}${r.rate !== null ? `, 30 Tage ${Math.round(r.rate * 100)} %` : ""}` }),
    );
  };
  routines.sort((a, b) => currentStreak(state, b, today) - currentStreak(state, a, today));

  return h(
    "div",
    {},
    h(
      "header",
      { class: "page-head" },
      h("h1", { class: "display", text: "Statistik" }),
      wTotal
        ? h("p", { class: "summary" }, "Diese Woche ", h("em", { text: String(wDone) }), ` von ${wTotal} Punkten abgehakt.`)
        : h("p", { class: "summary", text: "Noch keine Daten. Hak heute den ersten Punkt ab." }),
      h("p", { class: "tally-label", text: `${perfect} ${perfect === 1 ? "perfekter Tag" : "perfekte Tage"} in den letzten 30 Tagen, ${wFocus} Min. Fokus diese Woche.` }),
    ),
    h("section", { class: "block" }, h("h2", { text: "Diese Woche" }), h("div", { class: "bars" }, bars)),
    h(
      "section",
      { class: "block" },
      h("h2", { text: "Letzte 12 Wochen" }),
      heat,
      h(
        "div",
        { class: "heat-legend" },
        "0 %",
        [0.25, 0.5, 0.75, 1].map((o) => h("span", { class: "heat-cell" }, h("span", { vars: { "--o": String(o) } }))),
        "100 %",
      ),
    ),
    h(
      "section",
      { class: "block" },
      h("h2", { text: "Routinen" }),
      routines.length ? routines.map(habitRow) : h("p", { class: "habit-meta", text: "Noch keine Routinen. Leg auf „Heute“ eine an." }),
    ),
    ended.length ? h("section", { class: "block" }, h("h2", { text: "Beendet" }), ended.map(habitRow)) : null,
  );
}

// ---------- Einstellungen ----------

function isStandalone() {
  return navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
}

function openSettings() {
  openSheet("Einstellungen", (rerender) => {
    const st = state.settings;
    const out = [];

    out.push(
      h(
        "div",
        { class: "field" },
        h("span", { class: "field-label", text: "Darstellung" }),
        h(
          "div",
          { class: "seg", role: "group", "aria-label": "Darstellung" },
          [["system", "Wie iPhone"], ["light", "Hell"], ["dark", "Dunkel"]].map(([v, label]) =>
            h("button", { type: "button", "aria-pressed": String(st.theme === v), text: label, onclick: () => { st.theme = v; save(state); applyTheme(); rerender(); } }),
          ),
        ),
      ),
    );

    // Kategorien
    out.push(
      h(
        "div",
        { class: "field" },
        h("span", { class: "field-label", text: "Kategorien" }),
        state.cats.map((c) =>
          h(
            "div",
            { class: "cat-edit" },
            h("input", {
              type: "text",
              maxlength: "30",
              value: c.name,
              "aria-label": "Name der Kategorie",
              onchange: (e) => {
                const v = e.target.value.trim();
                if (v) c.name = v.slice(0, 30);
                else e.target.value = c.name;
                commit();
              },
            }),
            h("button", {
              type: "button",
              class: "icon-btn",
              "aria-label": `Kategorie ${c.name} löschen`,
              html: ICON.close,
              onclick: () => {
                const used = state.tasks.filter((t) => t.cat === c.id).length;
                if (!confirm(used ? `„${c.name}“ löschen? ${used} Aufgaben verlieren die Kategorie.` : `„${c.name}“ löschen?`)) return;
                state.cats = state.cats.filter((x) => x !== c);
                for (const t of state.tasks) if (t.cat === c.id) t.cat = null;
                commit();
                rerender();
              },
            }),
            h(
              "div",
              { class: "swatches", role: "group", "aria-label": "Farbe" },
              CAT_COLORS.map((col) =>
                h("button", { type: "button", class: "swatch", vars: { "--c": col }, "aria-label": `Farbe ${col}`, "aria-pressed": String(c.color === col), onclick: () => { c.color = col; commit(); rerender(); } }),
              ),
            ),
          ),
        ),
        state.cats.length < 20
          ? h("button", {
              type: "button",
              class: "btn",
              text: "Kategorie hinzufügen",
              onclick: () => {
                state.cats.push({ id: uid(), name: "Neue Kategorie", color: CAT_COLORS[state.cats.length % CAT_COLORS.length] });
                commit();
                rerender();
              },
            })
          : null,
      ),
    );

    // Fokus-Zeiten
    const num = (key, label, min, max) =>
      h(
        "label",
        { class: "inline" },
        h("span", { text: label, vars: { flex: "1" } }),
        h("input", {
          type: "number",
          inputmode: "numeric",
          min: String(min),
          max: String(max),
          value: String(st[key]),
          vars: { width: "96px" },
          onchange: (e) => {
            const v = Math.round(Number(e.target.value));
            st[key] = Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : st[key];
            e.target.value = String(st[key]);
            save(state);
            if (!timer.running) timer.reset();
          },
        }),
      );
    out.push(
      h(
        "div",
        { class: "field" },
        h("span", { class: "field-label", text: "Fokus-Timer (Minuten)" }),
        num("focusMin", "Fokus", 1, 180),
        num("shortMin", "Kurze Pause", 1, 60),
        num("longMin", "Lange Pause", 1, 90),
        num("longEvery", "Lange Pause nach Runden", 2, 10),
      ),
    );

    // Erinnerungen
    const perm = notificationsSupported() ? Notification.permission : "unsupported";
    out.push(
      h(
        "div",
        { class: "field" },
        h("span", { class: "field-label", text: "Erinnerungen" }),
        h("p", {
          class: "habit-meta",
          text: "Ohne eigenen Server kann eine Web-App auf dem iPhone nur melden, solange sie offen ist. Für echte Wecker übernimmst du Aufgaben mit Uhrzeit in deinen Kalender.",
        }),
        h("button", {
          type: "button",
          class: "btn",
          text: "Alle Aufgaben mit Uhrzeit in Kalender",
          onclick: () => exportCalendar(state.tasks.filter((t) => !(t.end && t.end <= ui.today)), "alle-erinnerungen"),
        }),
        perm === "unsupported"
          ? h("p", { class: "habit-meta", text: isStandalone() ? "Mitteilungen werden hier nicht unterstützt." : "Mitteilungen gehen erst, wenn Tagwerk auf dem Home-Bildschirm liegt." })
          : perm === "granted"
            ? h("p", { class: "habit-meta", text: "Mitteilungen sind erlaubt." })
            : h("button", {
                type: "button",
                class: "btn",
                text: "Mitteilungen erlauben",
                onclick: async () => {
                  const r = await requestNotifications();
                  toast(r === "granted" ? "Mitteilungen erlaubt." : "Mitteilungen nicht erlaubt. Ändern kannst du das in den iPhone-Einstellungen.");
                  rerender();
                },
              }),
      ),
    );

    // Daten
    const fileInput = h("input", {
      type: "file",
      accept: "application/json,.json",
      class: "visually-hidden",
      onchange: (e) => importBackup(e.target.files?.[0], rerender),
    });
    out.push(
      h(
        "div",
        { class: "field" },
        h("span", { class: "field-label", text: "Daten" }),
        h("p", { class: "habit-meta", text: "Alles bleibt nur auf diesem iPhone. Mach ab und zu ein Backup, zum Beispiel in iCloud Drive." }),
        h("div", { class: "actions" },
          h("button", { type: "button", class: "btn", text: "Backup exportieren", onclick: exportBackup }),
          h("button", { type: "button", class: "btn", text: "Backup laden", onclick: () => fileInput.click() }),
          fileInput,
        ),
        h("div", { class: "actions" },
          h("button", { type: "button", class: "btn", text: "Beispiele hinzufügen", onclick: () => { addSamples(); closeSheet(); } }),
          h("button", { type: "button", class: "btn danger", text: "Alles löschen", onclick: resetAll }),
        ),
      ),
    );

    if (!isStandalone()) {
      out.push(h("p", { class: "hint", text: "Als App installieren: in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“." }));
    }
    out.push(h("p", { class: "hint", text: `Tagwerk ${APP_VERSION}` }));
    return out;
  });
}

async function exportBackup() {
  const json = JSON.stringify(state, null, 2);
  const r = await shareFile(json, `tagwerk-backup-${ui.today}.json`, "application/json");
  if (r !== "aborted") toast("Backup erstellt.");
}

function importBackup(file, rerender) {
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    toast("Die Datei ist zu groß für ein Tagwerk-Backup.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try {
      parsed = JSON.parse(String(reader.result));
    } catch {
      toast("Das ist keine gültige Backup-Datei.");
      return;
    }
    const cleaned = cleanState(parsed);
    if (!confirm(`Backup mit ${cleaned.tasks.length} Aufgaben laden? Deine aktuellen Daten werden ersetzt.`)) return;
    state = cleaned;
    commit();
    rerender();
    toast("Backup geladen.");
  };
  reader.readAsText(file);
}

function resetAll() {
  if (!confirm("Wirklich alle Aufgaben, Haken und Statistiken löschen? Das lässt sich nicht rückgängig machen.")) return;
  state = defaultState();
  localStorage.removeItem("tagwerk.timer");
  timer.reset();
  closeSheet();
  commit();
  toast("Alles gelöscht.");
}

// ---------- Erinnerungen & Tageswechsel ----------

function checkClock() {
  const t = todayKey();
  if (t !== ui.today) {
    const followToday = ui.day === ui.today;
    ui.today = t;
    if (followToday) ui.day = t;
    render();
  }
  const due = dueReminders(state, ui.today, nowTime());
  if (!due.length) return;
  for (const task of due) state.settings.notified[task.id] = ui.today;
  save(state);
  const text = due.length === 1 ? `Fällig: ${due[0].title}` : `${due.length} Punkte sind fällig.`;
  if (document.visibilityState === "visible") toast(text);
  else notify("Tagwerk", text, "tagwerk-due");
  if (ui.tab === "heute") render();
}

// ---------- Start ----------

function init() {
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.tab = btn.dataset.tab;
      if (ui.tab === "heute") ui.day = ui.today;
      render();
      window.scrollTo(0, 0);
    });
  });
  $("#fab").innerHTML = ICON.plus;
  $("#fab").addEventListener("click", () => openEditor(null));
  document.querySelector('.tab[data-tab="heute"] .tab-icon').innerHTML = ICON.today;
  document.querySelector('.tab[data-tab="fokus"] .tab-icon').innerHTML = ICON.focus;
  document.querySelector('.tab[data-tab="statistik"] .tab-icon').innerHTML = ICON.stats;

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      timer.tick();
      checkClock();
      if (ui.tab === "fokus") render();
    }
  });
  setInterval(checkClock, 30000);
  window.addEventListener("resize", () => ui.tab === "heute" && render());

  render();
  setTimeout(checkClock, 1500);

  // Browser bitten, die Daten nicht automatisch zu löschen
  navigator.storage?.persist?.().catch(() => {});

  registerServiceWorker();
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  let updateRequested = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (updateRequested) location.reload();
  });
  navigator.serviceWorker
    .register("sw.js")
    .then((reg) => {
      const offer = (worker) =>
        toast("Neue Version verfügbar.", {
          label: "Neu laden",
          run: () => {
            updateRequested = true;
            worker.postMessage("SKIP_WAITING");
          },
        });
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w?.addEventListener("statechange", () => {
          if (w.state === "installed" && navigator.serviceWorker.controller) offer(w);
        });
      });
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    })
    .catch((err) => console.warn("Service Worker nicht registriert", err));
}

init();
