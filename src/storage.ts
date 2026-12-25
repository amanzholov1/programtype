import type { Lang } from "./snippets";

export type CaretStyle = "line" | "block" | "underline";
export type SoundKind = "off" | "click" | "thock";

export interface Settings {
  theme: string;
  lang: Lang;
  level: 0 | 1 | 2 | 3; // 0 = all
  skipComments: boolean;
  strict: boolean;
  syntax: boolean;
  caret: CaretStyle;
  smoothCaret: boolean;
  sound: SoundKind;
  fontSize: number;
  lines: number;
  lineNumbers: boolean;
  lastSnippet?: string;
}

export const DEFAULTS: Settings = {
  theme: "ink",
  lang: "go",
  level: 0,
  skipComments: true,
  strict: false,
  syntax: true,
  caret: "line",
  smoothCaret: true,
  sound: "off",
  fontSize: 20,
  lines: 12,
  lineNumbers: true,
};

export interface SavedResult {
  snippet: string;
  lang: Lang;
  wpm: number;
  raw: number;
  acc: number;
  consistency: number;
  timeMs: number;
  date: number;
}

const K_SETTINGS = "pt:settings";
const K_RESULTS = "pt:results";

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadSettings(): Settings {
  return { ...DEFAULTS, ...read<Partial<Settings>>(K_SETTINGS, {}) };
}

export function saveSettings(s: Settings) {
  localStorage.setItem(K_SETTINGS, JSON.stringify(s));
}

export function loadResults(): SavedResult[] {
  return read<SavedResult[]>(K_RESULTS, []);
}

export function saveResult(r: SavedResult) {
  const all = loadResults();
  all.push(r);
  localStorage.setItem(K_RESULTS, JSON.stringify(all.slice(-2000)));
}

export function bestFor(snippet: string, results = loadResults()): number {
  let best = 0;
  for (const r of results) if (r.snippet === snippet && r.wpm > best) best = r.wpm;
  return best;
}
