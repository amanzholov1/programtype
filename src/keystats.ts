import type { Keystroke } from "./engine";

/** [attempts, errors, total ms of correct strokes, number of timed strokes] */
export type Stat = [n: number, err: number, ms: number, nMs: number];

export interface KeyStats {
  chars: Record<string, Stat>;
  bigrams: Record<string, Stat>;
}

const KEY = "pt:keys";
// gaps longer than this are pauses (reading, thinking), not typing speed
const MAX_GAP = 1500;

export const keyLabel = (c: string) => (c === " " ? "␣" : c === "\n" ? "⏎" : c);
export const bigramLabel = (b: string) => [...b].map(keyLabel).join("");

const empty = (): KeyStats => ({ chars: {}, bigrams: {} });

function add(m: Record<string, Stat>, key: string, ok: boolean, ms: number | null) {
  const s = (m[key] ??= [0, 0, 0, 0]);
  s[0]++;
  if (!ok) s[1]++;
  if (ms !== null) {
    s[2] += ms;
    s[3]++;
  }
}

/** Per-char and per-bigram stats of a single run. */
export function runKeyStats(strokes: Keystroke[]): KeyStats {
  const ks = empty();
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    // one slip followed by more keys is one miss, not a dozen
    if (s.cascade) continue;
    const p = strokes[i - 1]?.cascade ? undefined : strokes[i - 1];
    const gap = p ? s.t - p.t : MAX_GAP;
    const ms = s.ok && gap < MAX_GAP ? gap : null;
    add(ks.chars, s.exp, s.ok, ms);
    // a bigram only counts when the previous key was hit correctly
    if (p?.ok) add(ks.bigrams, p.exp + s.exp, s.ok, ms);
  }
  return ks;
}

export function loadKeyStats(): KeyStats {
  try {
    const v = localStorage.getItem(KEY);
    return v ? { ...empty(), ...(JSON.parse(v) as KeyStats) } : empty();
  } catch {
    return empty();
  }
}

export function mergeKeyStats(run: KeyStats) {
  const all = loadKeyStats();
  for (const kind of ["chars", "bigrams"] as const) {
    for (const [k, v] of Object.entries(run[kind])) {
      const s = (all[kind][k] ??= [0, 0, 0, 0]);
      for (let i = 0; i < 4; i++) s[i] += v[i];
    }
  }
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function clearKeyStats() {
  localStorage.removeItem(KEY);
}

export const errRate = (s?: Stat) => (s && s[0] ? s[1] / s[0] : 0);
export const avgMs = (s?: Stat) => (s && s[3] ? s[2] / s[3] : 0);

/* ---------- weakness scoring ---------- */

export interface Scorer {
  strokes: number;
  globalErr: number;
  globalMs: number;
  char(c: string): number;
  bigram(b: string): number;
}

/**
 * Score 1.0 = your average. Above 1 = weaker than average. Counts are
 * smoothed towards the global mean (K pseudo-samples), so a key you
 * missed once out of two tries doesn't dominate.
 */
export function makeScorer(ks: KeyStats): Scorer {
  let n = 0;
  let err = 0;
  let ms = 0;
  let nMs = 0;
  for (const s of Object.values(ks.chars)) {
    n += s[0];
    err += s[1];
    ms += s[2];
    nMs += s[3];
  }
  const ge = Math.max(0.01, n ? err / n : 0.05);
  const gm = nMs ? ms / nMs : 250;
  const K = 10;
  const score = (s?: Stat) => {
    const e = ((s?.[1] ?? 0) + ge * K) / ((s?.[0] ?? 0) + K);
    const m = ((s?.[2] ?? 0) + gm * K) / ((s?.[3] ?? 0) + K);
    return 0.6 * (e / ge) + 0.4 * (m / gm);
  };
  const cache = new Map<string, number>();
  const cached = (key: string, s?: Stat) => {
    let v = cache.get(key);
    if (v === undefined) cache.set(key, (v = score(s)));
    return v;
  };
  return {
    strokes: n,
    globalErr: ge,
    globalMs: gm,
    char: (c) => cached(c, ks.chars[c]),
    bigram: (b) => cached("\u0000" + b, ks.bigrams[b]),
  };
}

/** Mean "excess weakness" over the chars the user will actually type. */
export function textWeakness(text: string, skip: Uint8Array, sc: Scorer): number {
  let sum = 0;
  let n = 0;
  let prev = "";
  for (let i = 0; i < text.length; i++) {
    if (skip[i]) continue;
    const c = text[i];
    let w = Math.max(0, sc.char(c) - 1);
    if (prev) w += Math.max(0, sc.bigram(prev + c) - 1);
    sum += w;
    n++;
    prev = c;
  }
  return n ? sum / n : 0;
}

/** Chars worth training, weakest first (needs enough samples). */
export function weakestChars(ks: KeyStats, sc: Scorer, limit = 6, minN = 8): string[] {
  return Object.entries(ks.chars)
    .filter(([, s]) => s[0] >= minN)
    .map(([c]) => [c, sc.char(c)] as const)
    .filter(([, v]) => v > 1.1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([c]) => c);
}
