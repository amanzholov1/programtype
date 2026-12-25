import { Engine, St } from "./engine";
import { tokenize } from "./highlight";
import { playKey } from "./sound";
import { liveAcc, liveWpm } from "./stats";
import type { Snippet } from "./snippets";
import type { Settings } from "./storage";

const $ = (id: string) => document.getElementById(id)!;

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };

// Physical key -> US layout char, so typing with a Cyrillic (or any other)
// layout still produces the code characters.
const US: Record<string, [string, string]> = {
  Backquote: ["`", "~"], Minus: ["-", "_"], Equal: ["=", "+"],
  BracketLeft: ["[", "{"], BracketRight: ["]", "}"], Backslash: ["\\", "|"],
  Semicolon: [";", ":"], Quote: ["'", '"'], Comma: [",", "<"], Period: [".", ">"],
  Slash: ["/", "?"], Digit1: ["1", "!"], Digit2: ["2", "@"], Digit3: ["3", "#"],
  Digit4: ["4", "$"], Digit5: ["5", "%"], Digit6: ["6", "^"], Digit7: ["7", "&"],
  Digit8: ["8", "*"], Digit9: ["9", "("], Digit0: ["0", ")"],
};

function keyChar(e: KeyboardEvent): string {
  const k = e.key;
  if (k.charCodeAt(0) < 128) return k;
  if (e.code.startsWith("Key")) {
    const c = e.code.slice(3).toLowerCase();
    return e.shiftKey ? c.toUpperCase() : c;
  }
  const m = US[e.code];
  return m ? m[e.shiftKey ? 1 : 0] : k;
}

export class TypingView {
  engine!: Engine;
  snippet!: Snippet;
  onFinish: (e: Engine) => void = () => {};

  private spans: HTMLElement[] = [];
  private rows: HTMLElement[] = [];
  private base: string[] = [];
  private lineOf = new Int32Array(0);
  private colOf = new Int32Array(0);
  private before = new Int32Array(0); // typeable chars before index
  private cw = 12;
  private lh = 35;
  private gutter = 0;
  private curRow = -1;
  private hereNl: HTMLElement | null = null;
  private ticker = 0;
  private idleTimer = 0;
  private idle = true;

  private code = $("code");
  private inner = $("inner");
  private caret = $("caret");
  private viewport = $("viewport");
  private progress = $("progress");
  private test = $("test");

  constructor(private settings: () => Settings) {}

  load(snippet: Snippet) {
    const s = this.settings();
    this.snippet = snippet;
    clearInterval(this.ticker);
    this.test.classList.remove("running");
    document.body.classList.remove("focus");

    const text = snippet.code;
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

    this.code.innerHTML = html;
    this.code.classList.toggle("mono", !s.syntax);
    this.code.classList.toggle("no-ln", !s.lineNumbers);
    this.spans = Array.from(this.code.querySelectorAll<HTMLElement>(".c"));
    this.rows = Array.from(this.code.querySelectorAll<HTMLElement>(".row"));

    this.caret.className = `caret idle ${s.caret}${s.smoothCaret ? " smooth" : ""}`;
    this.idle = true;
    this.curRow = -1;
    this.hereNl = null;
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
    const row = this.rows[0];
    if (row) {
      this.lh = row.getBoundingClientRect().height;
      this.gutter = (row.querySelector(".lc") as HTMLElement).offsetLeft;
    }
  }

  /** Re-measure and re-place after a font / size change without a reload. */
  relayout() {
    this.measure();
    this.place(false);
  }

  /** Returns true when the key was consumed. */
  key(e: KeyboardEvent): boolean {
    const eng = this.engine;
    if (!eng || eng.done) return false;
    const now = performance.now();
    let ch;

    if (e.key === "Backspace") {
      ch = eng.backspace(e.ctrlKey || e.altKey || e.metaKey);
    } else if (e.key === "Enter") {
      ch = eng.input("\n", now);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      ch = eng.input(keyChar(e), now);
    } else {
      return false;
    }
    e.preventDefault();
    if (!ch) return true;

    if (eng.started && !this.ticker && !eng.done) this.start();
    if (e.key !== "Backspace") playKey(this.settings().sound, ch.error);

    for (const i of ch.changed) {
      const st = eng.state[i];
      this.spans[i].className = this.base[i] + (st === St.Ok ? " ok" : st === St.Err ? " err" : "");
    }
    if (ch.flash !== undefined && this.spans[ch.flash]) {
      const el = this.spans[ch.flash];
      el.classList.remove("flash");
      void el.offsetWidth; // restart animation
      el.classList.add("flash");
    }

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
    if (!document.body.classList.contains("focus")) document.body.classList.add("focus");

    this.place(true);
    if (eng.done) this.finish();
    return true;
  }

  private start() {
    this.test.classList.add("running");
    this.ticker = window.setInterval(() => this.updateLive(performance.now()), 200);
  }

  private finish() {
    clearInterval(this.ticker);
    this.ticker = 0;
    this.test.classList.remove("running");
    document.body.classList.remove("focus");
    this.onFinish(this.engine);
  }

  stop() {
    clearInterval(this.ticker);
    this.ticker = 0;
  }

  private updateLive(now: number) {
    const e = this.engine;
    const elapsed = e.started ? now - e.startAt : 0;
    $("live-wpm").textContent = String(e.started ? liveWpm(e.correct, e.startAt, now) : 0);
    $("live-acc").textContent = String(liveAcc(e.strokes));
    const sec = Math.floor(elapsed / 1000);
    $("live-time").textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  }

  /** Moves caret + scrolls with pure arithmetic: no layout reads per key. */
  private place(animate: boolean) {
    const e = this.engine;
    const pos = Math.min(e.pos, e.text.length);
    const line = this.lineOf[pos];
    const col = this.colOf[pos];
    const x = this.gutter + col * this.cw;
    const y = line * this.lh;

    if (e.done) this.caret.classList.add("hidden");
    if (!animate) this.caret.classList.remove("smooth");
    this.caret.style.transform = `translate(${x}px, ${y}px)`;
    if (!animate && this.settings().smoothCaret) {
      requestAnimationFrame(() => this.caret.classList.add("smooth"));
    }

    if (line !== this.curRow) {
      this.rows[this.curRow]?.classList.remove("cur");
      this.rows[line]?.classList.add("cur");
      this.curRow = line;
      const visible = this.settings().lines;
      const maxTop = Math.max(0, this.rows.length - visible);
      const top = Math.min(maxTop, Math.max(0, line - Math.floor(visible / 3)));
      if (!animate) this.inner.style.transition = "none";
      this.inner.style.transform = `translateY(${-top * this.lh}px)`;
      if (!animate) requestAnimationFrame(() => (this.inner.style.transition = ""));
      this.viewport.classList.toggle("top-edge", top === 0);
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
