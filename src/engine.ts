import { Tok } from "./highlight";

export const enum St {
  Pending = 0,
  Ok = 1,
  Err = 2,
}

export interface Keystroke {
  t: number; // ms since start
  ok: boolean;
  exp: string; // the char that was expected at the caret
}

export interface EngineOpts {
  skipComments: boolean;
  /** Wrong key does not advance the cursor. */
  strict: boolean;
}

export interface Change {
  /** Indices whose state changed and need re-rendering. */
  changed: number[];
  /** The key was wrong (for sound / flash). */
  error: boolean;
  /** Index to flash when a wrong key did not advance. */
  flash?: number;
}

/**
 * Builds the "auto-skip" mask: characters the cursor jumps over and the user
 * never types. That is leading indentation, blank lines and (optionally)
 * comments together with the whitespace hugging them.
 */
export function buildSkipMask(text: string, toks: Uint8Array, skipComments: boolean): Uint8Array {
  const n = text.length;
  const skip = new Uint8Array(n);
  let lineStart = 0;
  while (lineStart <= n) {
    let lineEnd = text.indexOf("\n", lineStart);
    if (lineEnd < 0) lineEnd = n;

    // mark comment chars
    if (skipComments) {
      for (let i = lineStart; i < lineEnd; i++) if (toks[i] === Tok.Comment) skip[i] = 1;
    }
    // leading whitespace
    let i = lineStart;
    while (i < lineEnd && (text[i] === " " || skip[i])) skip[i++] = 1;
    // trailing whitespace before a skipped tail (e.g. "x := 1 // note")
    let j = lineEnd - 1;
    while (j >= i && (text[j] === " " || skip[j])) skip[j--] = 1;

    // A comment-only line swallows its own newline. A truly empty line
    // keeps it: blank lines need their own Enter, like in an editor.
    if (i >= lineEnd && lineEnd > lineStart && lineEnd < n) skip[lineEnd] = 1;
    lineStart = lineEnd + 1;
  }
  // nothing to type before the first real char (e.g. a leading comment block)
  let first = 0;
  while (first < n && (skip[first] || text[first] === "\n")) first++;
  for (let k = 0; k < first; k++) skip[k] = 1;
  // nothing to type after the last real char: skip the tail entirely
  let last = n - 1;
  while (last >= 0 && (skip[last] || text[last] === "\n")) last--;
  for (let k = last + 1; k < n; k++) skip[k] = 1;
  return skip;
}

export class Engine {
  readonly text: string;
  readonly skip: Uint8Array;
  readonly state: Uint8Array;
  readonly first: number; // first typeable index
  readonly typeable: number; // number of chars the user has to type
  pos: number;
  startAt = 0;
  endAt = 0;
  strokes: Keystroke[] = [];
  correct = 0; // chars currently in Ok state

  constructor(text: string, toks: Uint8Array, private opts: EngineOpts) {
    this.text = text;
    this.skip = buildSkipMask(text, toks, opts.skipComments);
    this.state = new Uint8Array(text.length);
    this.first = this.next(0);
    this.pos = this.first;
    let t = 0;
    for (let i = 0; i < text.length; i++) if (!this.skip[i]) t++;
    this.typeable = t;
  }

  get started() {
    return this.startAt > 0;
  }
  get done() {
    return this.pos >= this.text.length;
  }

  private next(i: number) {
    while (i < this.text.length && this.skip[i]) i++;
    return i;
  }
  private prev(i: number) {
    while (i >= 0 && this.skip[i]) i--;
    return i;
  }
  private set(i: number, s: St) {
    if (this.state[i] === St.Ok) this.correct--;
    if (s === St.Ok) this.correct++;
    this.state[i] = s;
  }

  /** `ch` is a single printable character or "\n" for Enter. */
  input(ch: string, now: number): Change | null {
    if (this.done) return null;
    if (!this.startAt) this.startAt = now;
    const i = this.pos;
    const expected = this.text[i];
    const ok = ch === expected;
    this.strokes.push({ t: now - this.startAt, ok, exp: expected });

    // Lines stay in sync: only Enter leaves a line, Enter never leaves early.
    if (!ok && (expected === "\n" || ch === "\n" || this.opts.strict)) {
      return { changed: [], error: true, flash: i };
    }

    this.set(i, ok ? St.Ok : St.Err);
    this.pos = this.next(i + 1);
    if (this.done) this.endAt = now;
    return { changed: [i], error: !ok };
  }

  backspace(word: boolean): Change | null {
    if (this.done || this.pos <= this.first) return null;
    let cur = this.prev(this.pos - 1);
    if (cur < 0) return null;
    const changed: number[] = [];
    const reset = (k: number) => {
      this.set(k, St.Pending);
      changed.push(k);
    };
    reset(cur);

    if (word && this.text[cur] !== "\n") {
      // like ctrl+backspace in an editor: spaces first, then the word
      let inWord = this.text[cur] !== " ";
      for (;;) {
        const q = this.prev(cur - 1);
        if (q < this.first) break;
        const c = this.text[q];
        if (c === "\n") break;
        if (!inWord) {
          if (c !== " ") inWord = true;
        } else if (c === " " || isBoundary(c) !== isBoundary(this.text[cur])) {
          break;
        }
        reset(q);
        cur = q;
      }
    }
    this.pos = cur;
    return { changed, error: false };
  }
}

// Treat punctuation runs and identifier runs as separate words.
function isBoundary(c: string) {
  return !/[A-Za-z0-9_]/.test(c);
}
