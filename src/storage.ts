import type { DrillKind, KeyGroup } from "./drills";
import type { WordList } from "./wordlist";
import type { KbLayout } from "./keyboard";
import { detectUiLang, type UiLang } from "./i18n";
import type { SqlCase } from "./sqlcase";
import type { Lang } from "./snippets";

export type CaretStyle = "line" | "block" | "underline";
/** Caret glide between chars (monkeytype-like): off / 85 / 110 / 150 ms. */
export type CaretGlide = "off" | "fast" | "medium" | "slow";
export const CARET_GLIDES: CaretGlide[] = ["off", "fast", "medium", "slow"];
export const CARET_MS: Record<CaretGlide, number> = { off: 0, fast: 85, medium: 110, slow: 150 };
export type SoundKind = "off" | "click" | "thock";
/** file: whole snippet; fragment: one function/statement; weak: fragments that hit your weak keys;
 *  drill: the "train" area (settings.drill picks the trainer) */
export type Mode = "file" | "fragment" | "weak" | "drill";
export type CodeMode = Exclude<Mode, "drill">;

export interface Settings {
  theme: string;
  /** last dark / light theme used: the sun-moon button switches between them */
  darkTheme: string;
  lightTheme: string;
  lang: Lang;
  level: 0 | 1 | 2 | 3; // 0 = all
  mode: Mode;
  drill: DrillKind;
  /** code mode to return to when leaving the train area */
  codeMode: CodeMode;
  /** keys trainer: symbols at a time */
  keysGroup: KeyGroup;
  /** symbols the trainers use; "" = all */
  trainChars: string;
  /** words / wrap trainers: how many of the most common words */
  wordList: WordList;
  /** words trainer: letters to see more often; "" = no priority */
  wordFocus: string;
  zen: boolean;
  sqlCase: SqlCase;
  font: string;
  uiLang: UiLang;
  skipComments: boolean;
  strict: boolean;
  syntax: boolean;
  caret: CaretStyle;
  smoothCaret: CaretGlide;
  sound: SoundKind;
  fontSize: number;
  lines: number;
  lineNumbers: boolean;
  /** on-screen keyboard under the code (touch typing) */
  keyboard: boolean;
  kbLayout: KbLayout;
  lastSnippet?: string;
}

export const DEFAULTS: Settings = {
  theme: "jetbrains dark",
  darkTheme: "jetbrains dark",
  lightTheme: "jetbrains light",
  lang: "go",
  level: 0,
  mode: "file",
  drill: "keys",
  codeMode: "file",
  keysGroup: 2,
  trainChars: "",
  wordList: 1000,
  wordFocus: "",
  zen: false,
  sqlCase: "upper",
  font: "jetbrains",
  uiLang: "en",
  skipComments: true,
  strict: false,
  syntax: true,
  caret: "line",
  smoothCaret: "medium",
  sound: "off",
  fontSize: 24,
  lines: 16,
  lineNumbers: true,
  keyboard: false,
  kbLayout: "ansi",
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
  // first visit: interface language and light/dark follow the browser / OS
  const prefersLight = typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches;
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const first = {
    uiLang: detectUiLang(),
    theme: prefersLight ? DEFAULTS.lightTheme : DEFAULTS.darkTheme,
    // ANSI vs ISO can't be detected up front: the first press of the ISO-only key switches it
    kbLayout: (mac ? "mac-ansi" : "ansi") as KbLayout,
  };
  const s = { ...DEFAULTS, ...first, ...read<Partial<Settings>>(K_SETTINGS, {}) };
  // older saves kept smooth caret as a boolean
  const g = s.smoothCaret as unknown;
  if (typeof g === "boolean" || !CARET_GLIDES.includes(g as CaretGlide)) s.smoothCaret = g === false ? "off" : "medium";
  return s;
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
