// Touch keyboards: they only open for a focused text field, and Android
// reports keydown as "Unidentified" (keyCode 229). So input from them is
// read off a hidden textarea: every `input` event is diffed against the
// previous value and replayed as chars / backspaces.
//
// Keys that arrive with a real keydown (desktop, iOS, hardware keyboards)
// are handled and preventDefault-ed in the keydown listener, so they never
// reach this textarea: nothing is counted twice.

export interface ImeHandlers {
  char(c: string): void;
  backspace(word: boolean): void;
  /** Whether the typing test currently accepts input. */
  active(): boolean;
}

// Kept in the field so a backspace always has something to delete and
// therefore always fires an input event.
const SENTINEL = "  ";

export function setupIme(el: HTMLTextAreaElement, h: ImeHandlers) {
  let last = SENTINEL;
  let composing = false;

  const reset = () => {
    el.value = SENTINEL;
    last = SENTINEL;
    el.setSelectionRange(SENTINEL.length, SENTINEL.length);
  };

  const flush = () => {
    const v = el.value;
    let p = 0;
    const n = Math.min(v.length, last.length);
    while (p < n && v[p] === last[p]) p++;
    const deleted = last.length - p;
    const inserted = v.slice(p);
    last = v;
    if (!h.active()) return;
    for (let i = 0; i < deleted; i++) h.backspace(false);
    for (const c of inserted) h.char(c === "\r" ? "\n" : c);
  };

  // IME composition (Android word-by-word input): apply each step as a diff,
  // but don't touch the field until the composition ends or the IME breaks.
  el.addEventListener("compositionstart", () => (composing = true));
  el.addEventListener("compositionend", () => {
    composing = false;
    flush();
    reset();
  });
  el.addEventListener("input", () => {
    flush();
    if (!composing) reset();
  });
  // a word delete from the keyboard's long-press / swipe
  el.addEventListener("beforeinput", (e) => {
    if (e.inputType === "deleteWordBackward" && h.active()) {
      e.preventDefault();
      h.backspace(true);
    }
  });
  el.addEventListener("focus", reset);
  // pasting the snippet would type it for you
  el.addEventListener("paste", (e) => e.preventDefault());
  el.addEventListener("drop", (e) => e.preventDefault());
  reset();
}

/** Phones and tablets: no hover, coarse pointer. */
export const isTouch = () => matchMedia("(pointer: coarse)").matches;
