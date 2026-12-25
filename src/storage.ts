import type { DrillKind } from "./drills";
import { detectUiLang, type UiLang } from "./i18n";
import type { SqlCase } from "./sqlcase";
import type { Lang } from "./snippets";

export type CaretStyle = "line" | "block" | "underline";
export type SoundKind = "off" | "click" | "thock";
/** file: whole snippet; fragment: one function/statement; weak: fragments that hit your weak keys */
export type Mode = "file" | "fragment" | "weak" | "drill";

export interface Settings {
  theme: string;
  lang: Lang;
  level: 0 | 1 | 2 | 3; // 0 = all
  mode: Mode;
  drill: DrillKind;
  zen: boolean;
  sqlCase: SqlCase;
  font: string;
  uiLang: UiLang;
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
  mode: "file",
  drill: "symbols",
  zen: false,
  sqlCase: "upper",
  font: "jetbrains",
  uiLang: "en",
  skipComments: true,
  strict: false,
  syntax: true,
  caret: "line",
  smoothCaret: true,
  sound: "off",
  fontSize: 24,
  lines: 16,
  lineNumbers: true,
};

export interface SavedResult {
  snippet: string;
  title?: string;
  mode?: Mode;
  drill?: boolean;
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
  // first visit: interface language follows the browser
  return { ...DEFAULTS, uiLang: detectUiLang(), ...read<Partial<Settings>>(K_SETTINGS, {}) };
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

/** Best wpm per snippet id, in one pass over the history. */
export function bestMap(results = loadResults()): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of results) if (r.wpm > (m.get(r.snippet) ?? 0)) m.set(r.snippet, r.wpm);
  return m;
}

export function bestFor(snippet: string, results = loadResults()): number {
  let best = 0;
  for (const r of results) if (r.snippet === snippet && r.wpm > best) best = r.wpm;
  return best;
}
