// timer.js – Fokus-Timer (Pomodoro).
// Trick: Wir zählen nicht Sekunden hoch, sondern merken uns die ENDZEIT.
// iOS pausiert Web-Apps im Hintergrund; beim Zurückkommen rechnet der Timer
// einfach "Endzeit - jetzt" und ist wieder genau.

const TIMER_KEY = "tagwerk.timer";

export const MODES = {
  focus: "Fokus",
  short: "Kurze Pause",
  long: "Lange Pause",
};

export class FocusTimer {
  constructor({ getSettings, onChange, onFinish, storage = globalThis.localStorage }) {
    this.getSettings = getSettings;
    this.onChange = onChange;
    this.onFinish = onFinish;
    this.storage = storage;
    this.mode = "focus";
    this.running = false;
    this.endAt = 0;
    this.remaining = this.duration("focus");
    this.round = 0; // abgeschlossene Fokus-Runden im aktuellen Zyklus
    this.taskId = null;
    this.audio = null;
    this.interval = null;
    this.restore();
  }

  duration(mode) {
    const s = this.getSettings();
    const min = mode === "focus" ? s.focusMin : mode === "short" ? s.shortMin : s.longMin;
    return min * 60 * 1000;
  }

  get total() {
    return this.duration(this.mode);
  }

  setMode(mode) {
    if (this.running || !MODES[mode]) return;
    this.mode = mode;
    this.remaining = this.duration(mode);
    this.changed();
  }

  start() {
    if (this.running) return;
    this.unlockAudio(); // iOS erlaubt Ton nur nach einem Tipp – der Start-Tipp zählt
    if (this.remaining <= 0) this.remaining = this.total;
    this.endAt = Date.now() + this.remaining;
    this.running = true;
    this.loop();
    this.changed();
  }

  pause() {
    if (!this.running) return;
    this.remaining = Math.max(0, this.endAt - Date.now());
    this.running = false;
    this.stopLoop();
    this.changed();
  }

  reset() {
    this.running = false;
    this.stopLoop();
    this.remaining = this.total;
    this.changed();
  }

  /** Vorspulen ans Ende (z. B. Pause überspringen) */
  skip() {
    this.running = false;
    this.stopLoop();
    this.finish(false);
  }

  /** Wird regelmäßig aufgerufen und beim Zurückkehren in die App */
  tick() {
    if (!this.running) return;
    this.remaining = Math.max(0, this.endAt - Date.now());
    if (this.remaining === 0) {
      this.running = false;
      this.stopLoop();
      this.finish(true);
    } else {
      this.onChange?.(this);
    }
  }

  finish(completed) {
    const finishedMode = this.mode;
    if (finishedMode === "focus" && completed) {
      this.round++;
      this.onFinish?.({ mode: finishedMode, minutes: Math.round(this.total / 60000), taskId: this.taskId });
    } else if (completed) {
      this.onFinish?.({ mode: finishedMode, minutes: 0 });
    }
    if (completed) this.beep();

    if (finishedMode === "focus") {
      this.mode = this.round > 0 && this.round % this.getSettings().longEvery === 0 ? "long" : "short";
    } else {
      this.mode = "focus";
    }
    this.remaining = this.total;
    this.changed();
  }

  loop() {
    this.stopLoop();
    this.interval = setInterval(() => this.tick(), 250);
  }

  stopLoop() {
    clearInterval(this.interval);
    this.interval = null;
  }

  changed() {
    this.persist();
    this.onChange?.(this);
  }

  persist() {
    try {
      const { mode, running, endAt, remaining, round, taskId } = this;
      this.storage.setItem(TIMER_KEY, JSON.stringify({ mode, running, endAt, remaining, round, taskId }));
    } catch {
      /* egal, Timer läuft trotzdem */
    }
  }

  restore() {
    try {
      const raw = JSON.parse(this.storage.getItem(TIMER_KEY) || "null");
      if (!raw || !MODES[raw.mode]) return;
      this.mode = raw.mode;
      this.round = Number.isInteger(raw.round) ? raw.round : 0;
      this.taskId = typeof raw.taskId === "string" ? raw.taskId : null;
      this.remaining = Number.isFinite(raw.remaining) ? raw.remaining : this.total;
      if (raw.running && Number.isFinite(raw.endAt)) {
        this.endAt = raw.endAt;
        this.running = true;
        // Ist der Timer abgelaufen, während die App zu war? Dann jetzt abschließen.
        queueMicrotask(() => {
          this.tick();
          if (this.running) this.loop();
        });
      }
    } catch {
      /* kaputter Eintrag -> frisch starten */
    }
  }

  // ---------- Ton ----------

  unlockAudio() {
    try {
      this.audio ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
      if (this.audio.state === "suspended") this.audio.resume();
    } catch {
      this.audio = null;
    }
  }

  beep() {
    const ctx = this.audio;
    if (!ctx) return;
    const t0 = ctx.currentTime;
    [0, 0.22, 0.44].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = i === 2 ? 880 : 660;
      gain.gain.setValueAtTime(0.0001, t0 + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, t0 + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + offset);
      osc.stop(t0 + offset + 0.2);
    });
  }
}

export function formatClock(ms) {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
