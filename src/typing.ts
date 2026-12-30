import { BACKSPACE, Engine, St, WORD_BACKSPACE, type Change, type InputEvent } from "./engine";
import { tokenize } from "./highlight";
import { playKey } from "./sound";
import { codeFor } from "./sqlcase";
import type { Snippet } from "./snippets";
import { CARET_MS, type Settings } from "./storage";

const $ = (id: string) => document.getElementById(id)!;

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };


/**
 * Restarts a CSS animation without a forced reflow: flip between two
 * classes that run the same keyframes under different names.
 */
function retrigger(el: Element, a: string, b: string) {
  if (el.classList.contains(a)) el.classList.replace(a, b);
  else if (el.classList.contains(b)) el.classList.replace(b, a);
  else el.classList.add(a);
}

export class TypingView {
  engine!: Engine;
  snippet!: Snippet;
  onFinish: (e: Engine) => void = () => {};
  /** Fired when a non-latin layout is detected (throttled by the caller). */
  onForeignLayout: () => void = () => {};
  /** After load and every input: what to type next, and whether the input was wrong. */
  onStep: (error: boolean) => void = () => {};
  replaying = false;

  private spans: HTMLElement[] = [];
  private rows: HTMLElement[] = [];
  private base: string[] = [];
  private lineOf = new Int32Array(0);
  private colOf = new Int32Array(0);
  private before = new Int32Array(0); // typeable chars before index
  private cw = 12;
  private lh = 35;
  private gutter = 0;
  private viewW = 1000; // viewport width, for horizontal follow
  private top = 0; // first visible row
  private sx = 0; // horizontal scroll in px
  private curRow = -1;
  private hereNl: HTMLElement | null = null;
  private ticker = 0;
  private lastFrame = 0;
  private shownWpm = 0;
  private shownAcc = 100;
  /** digits currently on screen: wpm, acc, seconds */
  private drawn = [-1, -1, -1];
  private liveWpmEl = $("live-wpm");
  private liveAccEl = $("live-acc");
  private liveTimeEl = $("live-time");
  private idleTimer = 0;
  private idle = true;
  private focused = false;
  private replayRaf = 0;
  /** Holds the pending wrong chars, inserted right before the caret's char. */
  private extraEl: HTMLElement | null = null;

  private code = $("code");
  private inner = $("inner");
  private caret = $("caret");
  private viewport = $("viewport");
  private progress = $("progress");
  private test = $("test");
  /** keys trainer: big tiles, the current one underlined (no caret) */
  private tiles = false;
  private curTile: HTMLElement | null = null;

  constructor(private settings: () => Settings) {}

  load(snippet: Snippet) {
    const s = this.settings();
    this.stopReplay();
    this.snippet = snippet;
    this.stop();
    this.test.classList.remove("running");
    this.setFocusMode(false);

    const text = codeFor(snippet, s.sqlCase);
    const toks = tokenize(text, snippet.lang);
    this.engine = new Engine(text, toks, {
      skipComments: s.skipComments && !snippet.plain,
      strict: s.strict || !!snippet.strict,
    });
    this.tiles = !!snippet.tiles;
    this.code.classList.toggle("tiles", this.tiles);
    this.test.classList.toggle("slow", this.tiles);
    this.curTile = null;
    const skip = this.engine.skip;

    // build all markup in one string: fastest way to get ~3k spans on screen
    const n = text.length;
    this.lineOf = new Int32Array(n + 1);
    this.colOf = new Int32Array(n + 1);
    this.base = new Array(n);
    let html = "";
    let line = 0;
    let col = 0;
    html += `<div class="row"><span class="ln">1</span><span class="lc">`;
    for (let i = 0; i < n; i++) {
      const ch = text[i];
      this.lineOf[i] = line;
      this.colOf[i] = col;
      let cls = `c t${toks[i]}`;
      if (skip[i]) cls += " sk";
      if (ch === "\n") {
        cls += " nl";
        this.base[i] = cls;
        html += `<span class="${cls}"> </span></span></div>`;
        line++;
        col = 0;
        html += `<div class="row"><span class="ln">${line + 1}</span><span class="lc">`;
      } else {
        this.base[i] = cls;
        html += `<span class="${cls}">${ESC[ch] ?? ch}</span>`;
        col++;
      }
    }
    this.lineOf[n] = line;
    this.colOf[n] = col;
    this.before = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) this.before[i + 1] = this.before[i] + (skip[i] ? 0 : 1);
    html += `</span></div>`;

    this.extraEl = null;
    this.code.innerHTML = html;
    this.code.classList.toggle("mono", !s.syntax || !!snippet.plain);
    this.code.classList.toggle("no-ln", !s.lineNumbers);
    retrigger(this.code, "enter-a", "enter-b");
    this.spans = Array.from(this.code.querySelectorAll<HTMLElement>(".c"));
    this.rows = Array.from(this.code.querySelectorAll<HTMLElement>(".row"));

    this.caret.className = `caret idle ${s.caret}${s.smoothCaret !== "off" ? " smooth" : ""}`;
    this.caret.style.setProperty("--glide", `${CARET_MS[s.smoothCaret]}ms`);
    this.idle = true;
    this.curRow = -1;
    this.hereNl = null;
    this.top = 0;
    this.sx = 0;
    this.measure();
    this.shownWpm = 0;
    this.shownAcc = 100;
    this.drawn = [-1, -1, -1];
    this.updateLive(performance.now(), true);
    this.place(false);
    this.onStep(false);
  }

  /** The char to type next: "\b" while wrong chars wait to be deleted, null when done. */
  get expected(): string | null {
    const e = this.engine;
    if (!e || e.done) return null;
    return e.extras.length ? "\b" : e.text[e.pos];
  }

  measure() {
    const probe = document.createElement("span");
    probe.textContent = "x".repeat(100);
    probe.style.visibility = "hidden";
    this.code.appendChild(probe);
    this.cw = probe.getBoundingClientRect().width / 100;
    probe.remove();
    this.viewW = this.viewport.clientWidth;
    const row = this.rows[0];
    if (row) {
      this.lh = row.getBoundingClientRect().height;
      this.gutter = (row.querySelector(".lc") as HTMLElement).offsetLeft;
    }
  }

  /** Re-measure and re-place after a font / size change without a reload. */
  relayout() {
    this.measure();
    this.curRow = -1; // force the scroll to be recomputed
    this.place(false);
  }

  /** Keyboard entry point. Returns true when the key was consumed. */
  key(e: KeyboardEvent): boolean {
    if (this.replaying) return false;
    const eng = this.engine;
    if (!eng || eng.done) return false;
    let k: string;
    if (e.key === "Backspace") k = e.ctrlKey || e.altKey || e.metaKey ? WORD_BACKSPACE : BACKSPACE;
    else if (e.key === "Enter") k = "\n";
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      k = e.key;
      // Cyrillic etc.: it's simply wrong, but tell the user why.
      if (k.charCodeAt(0) > 127 && /\p{L}/u.test(k)) this.onForeignLayout();
    } else return false;
    e.preventDefault();
    this.apply(k, performance.now(), true);
    return true;
  }

  /** Whether typed input would be accepted right now. */
  get accepting() {
    return !!this.engine && !this.engine.done && !this.replaying;
  }

  /** Input from the touch keyboard (see ime.ts). */
  typeChar(c: string) {
    if (!this.accepting) return;
    if (c.charCodeAt(0) > 127 && /\p{L}/u.test(c)) this.onForeignLayout();
    this.apply(c, performance.now(), true);
  }

  typeBackspace(word: boolean) {
    if (!this.accepting) return;
    this.apply(word ? WORD_BACKSPACE : BACKSPACE, performance.now(), true);
  }

  /** Applies one input (from the keyboard or a replay) and updates the DOM. */
  private apply(k: string, now: number, live: boolean) {
    const eng = this.engine;
    const ch: Change | null =
      k === BACKSPACE || k === WORD_BACKSPACE ? eng.backspace(k === WORD_BACKSPACE, now) : eng.input(k, now);
    if (!ch) return;

    if (eng.started && !this.ticker && !eng.done) this.start();
    if (live && k !== BACKSPACE && k !== WORD_BACKSPACE) playKey(this.settings().sound, ch.error);

    for (const i of ch.changed) this.paint(i);
    if (ch.extras) this.renderExtras();
    if (ch.flash !== undefined && this.spans[ch.flash]) retrigger(this.spans[ch.flash], "flash-a", "flash-b");
    if (ch.error) retrigger(this.caret, "bad-a", "bad-b");

    // classList.add on an existing class still invalidates style, so guard it
    if (this.idle) {
      this.caret.classList.remove("idle");
      this.idle = false;
    }
    clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      this.caret.classList.add("idle");
      this.idle = true;
    }, 700);
    if (live) this.setFocusMode(true);

    this.place(true);
    this.onStep(ch.error);
    if (eng.done) this.finish();
  }

  private paint(i: number) {
    const eng = this.engine;
    const st = eng.state[i];
    let cls = this.base[i];
    if (st === St.Ok) cls += eng.wasErr[i] ? " ok fix" : " ok";
    // the expected char waiting behind wrong chars
    else if (i === eng.pos && eng.extras.length) cls += " blocked";
    if (this.spans[i] === this.curTile) cls += " cur";
    this.spans[i].className = cls;
  }

  /** Wrong chars live in one span in front of the expected char, so the rest
   *  of the line shifts right by itself: no layout math needed. */
  private renderExtras() {
    const eng = this.engine;
    const target = this.spans[eng.pos];
    if (!eng.extras.length || !target) {
      this.extraEl?.remove();
      this.extraEl = null;
      return;
    }
    if (!this.extraEl) {
      this.extraEl = document.createElement("span");
      this.extraEl.className = "extra";
    }
    if (this.extraEl.nextSibling !== target) target.before(this.extraEl);
    // shown exactly as typed: a stray space is a red box (from .extra's background)
    this.extraEl.textContent = eng.extras.join("");
    retrigger(this.extraEl, "pop-a", "pop-b");
  }

  /** Mouse moved: bring the chrome back. */
  leaveFocus() {
    this.setFocusMode(false);
  }

  private setFocusMode(on: boolean) {
    if (this.focused === on) return;
    this.focused = on;
    document.body.classList.toggle("focus", on);
  }

  private start() {
    this.test.classList.add("running");
    this.lastFrame = performance.now();
    const frame = (now: number) => {
      this.updateLive(now);
      this.ticker = requestAnimationFrame(frame);
    };
    this.ticker = requestAnimationFrame(frame);
  }

  private finish() {
    this.stop();
    this.test.classList.remove("running");
    this.setFocusMode(false);
    this.onFinish(this.engine);
  }

  stop() {
    cancelAnimationFrame(this.ticker);
    this.ticker = 0;
  }

  /* ---------- replay ---------- */

  /** Re-types a recorded run with its original timing. */
  replay(snippet: Snippet, events: InputEvent[], speed = 1) {
    this.load(snippet);
    this.replaying = true;
    this.test.classList.add("replaying");
    let i = 0;
    const t0 = performance.now();
    const tick = () => {
      const elapsed = (performance.now() - t0) * speed;
      // replay time base: engine timestamps are relative to its own start
      while (i < events.length && events[i].t <= elapsed) {
        this.apply(events[i].k, t0 + events[i].t / speed, false);
        i++;
      }
      if (i < events.length && this.replaying) this.replayRaf = requestAnimationFrame(tick);
    };
    this.replayRaf = requestAnimationFrame(tick);
  }

  stopReplay() {
    cancelAnimationFrame(this.replayRaf);
    this.replaying = false;
    this.test.classList.remove("replaying");
  }

  /**
   * Live numbers, once per animation frame while running. wpm / accuracy ease
   * towards their target (no jumps), the clock flips exactly on the second, and
   * the DOM is only written when a shown digit actually changes.
   */
  private updateLive(now: number, snap = false) {
    const e = this.engine;
    const elapsed = e.started ? Math.max(0, now - e.startAt) : 0;
    // the first keystrokes would read as 300 wpm: average over at least 2s
    const wpm = e.started ? e.correct / 5 / (Math.max(elapsed, 2000) / 60000) : 0;
    const n = e.strokes.length;
    const acc = n ? (e.okStrokes / n) * 100 : 100;
    const dt = Math.min(100, now - this.lastFrame);
    this.lastFrame = now;
    // exponential ease, ~0.2s to settle, independent of frame rate
    const k = snap ? 1 : 1 - Math.exp(-dt / 200);
    this.shownWpm += (wpm - this.shownWpm) * k;
    this.shownAcc += (acc - this.shownAcc) * k;
    const w = Math.round(this.shownWpm);
    // settled: show the exact floor (100 only when nothing was missed)
    const a = Math.abs(acc - this.shownAcc) < 0.5 ? Math.floor(acc) : Math.round(this.shownAcc);
    const sec = Math.floor(elapsed / 1000);
    if (w !== this.drawn[0]) this.liveWpmEl.textContent = String((this.drawn[0] = w));
    if (a !== this.drawn[1]) this.liveAccEl.textContent = String((this.drawn[1] = a));
    if (sec !== this.drawn[2]) this.liveTimeEl.textContent = `${Math.floor(sec / 60)}:${String((this.drawn[2] = sec) % 60).padStart(2, "0")}`;
  }

  /** Moves caret + scrolls with pure arithmetic: no layout reads per key. */
  private place(animate: boolean) {
    const e = this.engine;
    if (this.tiles) {
      const t = this.spans[e.pos] ?? null;
      if (t !== this.curTile) {
        this.curTile?.classList.remove("cur");
        t?.classList.add("cur");
        this.curTile = t;
      }
      return;
    }
    const pos = Math.min(e.pos, e.text.length);
    const line = this.lineOf[pos];
    // pending wrong chars push the caret (and the line) to the right
    const col = this.colOf[pos] + e.extras.length;
    const x = this.gutter + col * this.cw;
    const y = line * this.lh;

    if (e.done) this.caret.classList.add("hidden");
    if (!animate) this.caret.classList.remove("smooth");
    this.caret.style.transform = `translate(${x}px, ${y}px)`;
    if (!animate && this.settings().smoothCaret !== "off") {
      requestAnimationFrame(() => this.caret.classList.add("smooth"));
    }

    let moved = false;
    if (line !== this.curRow) {
      this.rows[this.curRow]?.classList.remove("cur");
      this.rows[line]?.classList.add("cur");
      this.curRow = line;
      const visible = this.settings().lines;
      const maxTop = Math.max(0, this.rows.length - visible);
      this.top = Math.min(maxTop, Math.max(0, line - Math.floor(visible / 3)));
      this.viewport.classList.toggle("top-edge", this.top === 0);
      moved = true;
    }
    // Big fonts: lines can be wider than the viewport. Keep the caret
    // visible by sliding left once it gets near the right edge.
    const room = this.viewW - 6 * this.cw;
    const sx = x > room ? Math.ceil(x - room + 2 * this.cw) : 0;
    if (sx !== this.sx) {
      this.sx = sx;
      moved = true;
    }
    if (moved) {
      if (!animate) this.inner.style.transition = "none";
      this.inner.style.transform = `translate(${-this.sx}px, ${-this.top * this.lh}px)`;
      if (!animate) requestAnimationFrame(() => (this.inner.style.transition = ""));
    }

    const nl = this.spans[pos];
    const isNl = !!nl && e.text[pos] === "\n";
    if (this.hereNl !== (isNl ? nl : null)) {
      this.hereNl?.classList.remove("here");
      this.hereNl = isNl ? nl : null;
      this.hereNl?.classList.add("here");
    }

    this.progress.style.transform = `scaleX(${this.before[pos] / Math.max(1, e.typeable)})`;
  }
}
