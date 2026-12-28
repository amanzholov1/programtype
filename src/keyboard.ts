// On-screen keyboard for touch typists: shows which key comes next, which
// finger presses it (and which shift), and flashes the key you actually hit.
//
// Keys are physical (KeyboardEvent.code), drawn from a physical form factor:
//   ansi / iso   — PC keyboards (ISO = the European one: tall enter, extra key
//                  next to left shift)
//   mac-ansi / mac-iso — MacBook keyboards. On a Mac ISO board the key left of
//                  1 is § and the key next to left shift is ` ~.
// Legends are always the US / "ABC" layout: that is what code is typed with.

export type KbLayout = "ansi" | "iso" | "mac-ansi" | "mac-iso";
export const KB_LAYOUTS: KbLayout[] = ["ansi", "iso", "mac-ansi", "mac-iso"];
export const KB_LAYOUT_LABEL: Record<KbLayout, string> = {
  ansi: "ANSI",
  iso: "ISO",
  "mac-ansi": "Mac ANSI",
  "mac-iso": "Mac ISO",
};
export const isIso = (l: KbLayout) => l === "iso" || l === "mac-iso";
export const isMac = (l: KbLayout) => l.startsWith("mac");

/** 0-3 left pinky..index, 4 thumbs, 5-8 right index..pinky */
export type Finger = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export const FINGER_KEYS = ["lp", "lr", "lm", "li", "th", "ri", "rm", "rr", "rp"] as const;

export interface PhysKey {
  code: string;
  x: number; // in key units (1u = one letter key)
  y: number; // row
  w: number;
  h?: number; // rows, default 1
  base?: string; // unshifted char it types ("" = modifier / function key)
  shift?: string; // shifted char
  label?: string; // text for non-character keys
  finger: Finger;
  iso?: boolean; // the L-shaped ISO enter
  home?: boolean; // F / J bumps
}

// [code, unshifted, shifted, finger]
type K = [string, string, string, Finger];
const NUM_ROW: K[] = [
  ["Digit1", "1", "!", 0],
  ["Digit2", "2", "@", 1],
  ["Digit3", "3", "#", 2],
  ["Digit4", "4", "$", 3],
  ["Digit5", "5", "%", 3],
  ["Digit6", "6", "^", 5],
  ["Digit7", "7", "&", 5],
  ["Digit8", "8", "*", 6],
  ["Digit9", "9", "(", 7],
  ["Digit0", "0", ")", 8],
  ["Minus", "-", "_", 8],
  ["Equal", "=", "+", 8],
];
const TOP_ROW: K[] = [
  ["KeyQ", "q", "Q", 0],
  ["KeyW", "w", "W", 1],
  ["KeyE", "e", "E", 2],
  ["KeyR", "r", "R", 3],
  ["KeyT", "t", "T", 3],
  ["KeyY", "y", "Y", 5],
  ["KeyU", "u", "U", 5],
  ["KeyI", "i", "I", 6],
  ["KeyO", "o", "O", 7],
  ["KeyP", "p", "P", 8],
  ["BracketLeft", "[", "{", 8],
  ["BracketRight", "]", "}", 8],
];
const HOME_ROW: K[] = [
  ["KeyA", "a", "A", 0],
  ["KeyS", "s", "S", 1],
  ["KeyD", "d", "D", 2],
  ["KeyF", "f", "F", 3],
  ["KeyG", "g", "G", 3],
  ["KeyH", "h", "H", 5],
  ["KeyJ", "j", "J", 5],
  ["KeyK", "k", "K", 6],
  ["KeyL", "l", "L", 7],
  ["Semicolon", ";", ":", 8],
  ["Quote", "'", '"', 8],
];
const BOTTOM_ROW: K[] = [
  ["KeyZ", "z", "Z", 0],
  ["KeyX", "x", "X", 1],
  ["KeyC", "c", "C", 2],
  ["KeyV", "v", "V", 3],
  ["KeyB", "b", "B", 3],
  ["KeyN", "n", "N", 5],
  ["KeyM", "m", "M", 5],
  ["Comma", ",", "<", 6],
  ["Period", ".", ">", 7],
  ["Slash", "/", "?", 8],
];

function row(keys: K[], x: number, y: number, out: PhysKey[]): number {
  for (const [code, base, shift, finger] of keys) {
    out.push({ code, x, y, w: 1, base, shift, finger, home: code === "KeyF" || code === "KeyJ" });
    x++;
  }
  return x;
}
const fn = (code: string, label: string, x: number, y: number, w: number, finger: Finger, h?: number): PhysKey => ({
  code,
  label,
  x,
  y,
  w,
  h,
  base: "",
  finger,
});

/** Total width of every layout, in key units. */
export const KB_WIDTH = 15;
export const KB_ROWS = 5;

export function buildLayout(layout: KbLayout): PhysKey[] {
  const mac = isMac(layout);
  const iso = isIso(layout);
  const k: PhysKey[] = [];

  // number row
  k.push(
    mac && iso
      ? { code: "Backquote", x: 0, y: 0, w: 1, base: "§", shift: "±", finger: 0 }
      : { code: "Backquote", x: 0, y: 0, w: 1, base: "`", shift: "~", finger: 0 },
  );
  row(NUM_ROW, 1, 0, k);
  k.push(fn("Backspace", mac ? "delete" : "backspace", 13, 0, 2, 8));

  // top row
  k.push(fn("Tab", "tab", 0, 1, 1.5, 0));
  row(TOP_ROW, 1.5, 1, k);
  if (iso) k.push({ ...fn("Enter", mac ? "return" : "enter", 13.5, 1, 1.5, 8, 2), base: "\n", iso: true });
  else k.push({ code: "Backslash", x: 13.5, y: 1, w: 1.5, base: "\\", shift: "|", finger: 8 });

  // home row
  k.push(fn("CapsLock", "caps lock", 0, 2, 1.75, 0));
  row(HOME_ROW, 1.75, 2, k);
  if (iso) k.push({ code: "Backslash", x: 12.75, y: 2, w: 1, base: "\\", shift: "|", finger: 8 });
  else k.push({ ...fn("Enter", mac ? "return" : "enter", 12.75, 2, 2.25, 8), base: "\n" });

  // bottom row
  if (iso) {
    k.push(fn("ShiftLeft", "shift", 0, 3, 1.25, 0));
    k.push(
      mac
        ? { code: "IntlBackslash", x: 1.25, y: 3, w: 1, base: "`", shift: "~", finger: 0 }
        : // a US layout on an ISO board types \ here too; the main \ key is preferred
          { code: "IntlBackslash", x: 1.25, y: 3, w: 1, base: "\\", shift: "|", finger: 0 },
    );
    row(BOTTOM_ROW, 2.25, 3, k);
  } else {
    k.push(fn("ShiftLeft", "shift", 0, 3, 2.25, 0));
    row(BOTTOM_ROW, 2.25, 3, k);
  }
  k.push(fn("ShiftRight", "shift", 12.25, 3, 2.75, 8));

  // space row
  if (mac) {
    k.push(fn("Fn", "fn", 0, 4, 1, 0));
    k.push(fn("ControlLeft", "⌃", 1, 4, 1, 0));
    k.push(fn("AltLeft", "⌥", 2, 4, 1, 4));
    k.push(fn("MetaLeft", "⌘", 3, 4, 1.25, 4));
    k.push({ ...fn("Space", "", 4.25, 4, 5.5, 4), base: " " });
    k.push(fn("MetaRight", "⌘", 9.75, 4, 1.25, 4));
    k.push(fn("AltRight", "⌥", 11, 4, 1, 4));
    k.push(fn("ArrowLeft", "◀", 12, 4, 1, 8));
    k.push(fn("ArrowUp", "▲", 13, 4, 1, 8, 0.5));
    k.push(fn("ArrowDown", "▼", 13, 4.5, 1, 8, 0.5));
    k.push(fn("ArrowRight", "▶", 14, 4, 1, 8));
  } else {
    k.push(fn("ControlLeft", "ctrl", 0, 4, 1.25, 0));
    k.push(fn("MetaLeft", "win", 1.25, 4, 1.25, 4));
    k.push(fn("AltLeft", "alt", 2.5, 4, 1.25, 4));
    k.push({ ...fn("Space", "", 3.75, 4, 6.25, 4), base: " " });
    k.push(fn("AltRight", iso ? "alt gr" : "alt", 10, 4, 1.25, 4));
    k.push(fn("MetaRight", "win", 11.25, 4, 1.25, 4));
    k.push(fn("ContextMenu", "menu", 12.5, 4, 1.25, 8));
    k.push(fn("ControlRight", "ctrl", 13.75, 4, 1.25, 8));
  }
  return k;
}

export interface Target {
  key: PhysKey;
  /** shift key to hold, on the other hand */
  shift?: PhysKey;
}

/** char -> key to press (+ shift). "\b" = backspace. */
export function keyMap(keys: PhysKey[]): Map<string, Target> {
  const byCode = new Map(keys.map((k) => [k.code, k]));
  const m = new Map<string, Target>();
  // later keys never override earlier ones: the main \ wins over the ISO extra key
  const order = [...keys].sort((a, b) => (a.code === "IntlBackslash" ? 1 : 0) - (b.code === "IntlBackslash" ? 1 : 0));
  for (const k of order) {
    if (k.base && !m.has(k.base)) m.set(k.base, { key: k });
    if (k.shift && !m.has(k.shift)) {
      // shift with the opposite hand
      const shift = byCode.get(k.finger <= 4 ? "ShiftRight" : "ShiftLeft");
      m.set(k.shift, { key: k, shift });
    }
  }
  const bs = byCode.get("Backspace");
  if (bs) m.set("\b", { key: bs });
  return m;
}

/** Renders the keyboard and drives its highlights. Cheap per keystroke:
 *  only the previous and next targets change class. */
export class OnScreenKeyboard {
  private els = new Map<string, HTMLElement>();
  private map = new Map<string, Target>();
  private lit: HTMLElement[] = [];
  private layout: KbLayout | null = null;
  private hint: HTMLElement;
  private board: HTMLElement;
  private fingerName: (f: Finger) => string = () => "";
  /** last target shown: most keystrokes change nothing on the keyboard */
  private shown: Target | undefined | null = null;
  private hintKey = "";

  constructor(root: HTMLElement) {
    root.innerHTML = `<div class="kb-board"></div><div class="kb-hint"></div>`;
    this.board = root.querySelector(".kb-board") as HTMLElement;
    this.hint = root.querySelector(".kb-hint") as HTMLElement;
  }

  setLayout(layout: KbLayout, fingerName: (f: Finger) => string) {
    this.fingerName = fingerName;
    if (layout === this.layout) return;
    this.layout = layout;
    const keys = buildLayout(layout);
    this.map = keyMap(keys);
    this.els.clear();
    this.lit = [];
    this.shown = null;
    this.hintKey = "";
    const shown = (k: PhysKey) => {
      if (k.label !== undefined) return `<span class="kb-fn">${k.label}</span>`;
      const letter = /^[a-z]$/.test(k.base!);
      return letter
        ? `<span class="kb-main">${k.base}</span>`
        : `<span class="kb-shift">${esc(k.shift ?? "")}</span><span class="kb-main">${esc(k.base!)}</span>`;
    };
    this.board.innerHTML = keys
      .map(
        (k) =>
          `<div class="kb-key f${k.finger}${k.iso ? " iso-enter" : ""}${k.home ? " home" : ""}${k.label !== undefined ? " fnk" : ""}" data-code="${k.code}" style="--x:${k.x};--y:${k.y};--w:${k.w};--h:${k.h ?? 1}">${shown(k)}</div>`,
      )
      .join("");
    for (const el of this.board.querySelectorAll<HTMLElement>(".kb-key")) this.els.set(el.dataset.code!, el);
  }

  /** Highlights the key (and shift) for the next char; null = nothing to type. */
  next(ch: string | null) {
    const t = ch === null ? undefined : this.map.get(ch);
    if (t === this.shown) return; // same key (or same nothing) as before: no DOM work
    this.shown = t;
    for (const el of this.lit) el.classList.remove("next");
    this.lit = [];
    if (!t) {
      this.hint.textContent = "";
      this.hintKey = "";
      return;
    }
    const main = this.els.get(t.key.code);
    if (main) this.lit.push(main);
    const sh = t.shift && this.els.get(t.shift.code);
    if (sh) this.lit.push(sh);
    for (const el of this.lit) el.classList.add("next");
    const hintKey = `${t.key.finger}|${t.shift?.finger ?? ""}`;
    if (hintKey === this.hintKey) return;
    this.hintKey = hintKey;
    this.hint.innerHTML =
      `<i class="dot f${t.key.finger}"></i>${this.fingerName(t.key.finger)}` +
      (t.shift ? ` <span class="plus">+</span> <i class="dot f${t.shift.finger}"></i>${this.fingerName(t.shift.finger)} (shift)` : "");
  }

  /** Flash the physical key that was pressed. */
  press(code: string, ok: boolean) {
    const el = this.els.get(code);
    if (!el) return;
    const [a, b] = ok ? ["hit-a", "hit-b"] : ["miss-a", "miss-b"];
    el.classList.remove("hit-a", "hit-b", "miss-a", "miss-b");
    // alternate classes so the animation restarts without a forced reflow
    el.classList.add(el.dataset.flip === "1" ? b : a);
    el.dataset.flip = el.dataset.flip === "1" ? "0" : "1";
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
