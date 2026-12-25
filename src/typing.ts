import { BACKSPACE, Engine, St, WORD_BACKSPACE, type Change, type InputEvent } from "./engine";
import { tokenize } from "./highlight";
import { playKey } from "./sound";
import { codeFor } from "./sqlcase";
import { liveWpm } from "./stats";
import type { Snippet } from "./snippets";
import type { Settings } from "./storage";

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
    this.engine = new Engine(text, toks, { skipComments: s.skipComments, strict: s.strict });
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
    this.code.classList.toggle("mono", !s.syntax);
    this.code.classList.toggle("no-ln", !s.lineNumbers);
    retrigger(this.code, "enter-a", "enter-b");
    this.spans = Array.from(this.code.querySelectorAll<HTMLElement>(".c"));
    this.rows = Array.from(this.code.querySelectorAll<HTMLElement>(".row"));

    this.caret.className = `caret idle ${s.caret}${s.smoothCaret ? " smooth" : ""}`;
    this.idle = true;
    this.curRow = -1;
    this.hereNl = null;
    this.top = 0;
    this.sx = 0;
    this.measure();
    this.updateLive(performance.now());
    this.place(false);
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
    if (eng.done) this.finish();
  }

  private paint(i: number) {
    const eng = this.engine;
    const st = eng.state[i];
    let cls = this.base[i];
    if (st === St.Ok) cls += eng.wasErr[i] ? " ok fix" : " ok";
    // the expected char waiting behind wrong chars
    else if (i === eng.pos && eng.extras.length) cls += " blocked";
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
    this.ticker = window.setInterval(() => this.updateLive(performance.now()), 250);
  }

  private finish() {
    this.stop();
    this.test.classList.remove("running");
    this.setFocusMode(false);
    this.onFinish(this.engine);
  }

  stop() {
    clearInterval(this.ticker);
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

  private updateLive(now: number) {
    const e = this.engine;
    const elapsed = e.started ? now - e.startAt : 0;
    $("live-wpm").textContent = String(e.started ? liveWpm(e.correct, e.startAt, now) : 0);
    const n = e.strokes.length;
    $("live-acc").textContent = String(n ? Math.floor((e.okStrokes / n) * 100) : 100);
    const sec = Math.floor(elapsed / 1000);
    $("live-time").textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  }

  /** Moves caret + scrolls with pure arithmetic: no layout reads per key. */
  private place(animate: boolean) {
    const e = this.engine;
    const pos = Math.min(e.pos, e.text.length);
    const line = this.lineOf[pos];
    // pending wrong chars push the caret (and the line) to the right
    const col = this.colOf[pos] + e.extras.length;
    const x = this.gutter + col * this.cw;
    const y = line * this.lh;

    if (e.done) this.caret.classList.add("hidden");
    if (!animate) this.caret.classList.remove("smooth");
    this.caret.style.transform = `translate(${x}px, ${y}px)`;
    if (!animate && this.settings().smoothCaret) {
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
