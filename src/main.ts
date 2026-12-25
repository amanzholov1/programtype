import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/400-italic.css";
import "@fontsource/jetbrains-mono/600.css";
import "./styles.css";

import { buildSkipMask } from "./engine";
import { fragmentsOf } from "./fragments";
import { tokenize } from "./highlight";
import {
  clearKeyStats,
  keyLabel,
  loadKeyStats,
  makeScorer,
  mergeKeyStats,
  runKeyStats,
  textWeakness,
  weakestChars,
} from "./keystats";
import { allSnippets, displayTitle, LANG_LABEL, LANGS, LEVEL_LABEL, type Snippet } from "./snippets";
import { computeResult } from "./stats";
import { bestFor, loadSettings, saveResult, saveSettings, type Mode, type Settings } from "./storage";
import { openStats } from "./statsview";
import { applyTheme } from "./themes";
import { TypingView } from "./typing";
import { activeModal, levelDots, openPicker, openSettings, renderResult } from "./ui";

const $ = (id: string) => document.getElementById(id)!;

let settings: Settings = loadSettings();
const snippets = allSnippets();
const view = new TypingView(() => settings);
let current: Snippet;
let showingResult = false;
const recent: string[] = [];

/* ---------- settings ---------- */

function applyVisualSettings() {
  applyTheme(settings.theme);
  const root = document.documentElement.style;
  root.setProperty("--fs", `${settings.fontSize}px`);
  root.setProperty("--lines", String(settings.lines));
  document.documentElement.style.colorScheme = settings.theme === "paper" ? "light" : "dark";
}

function update(patch: Partial<Settings>) {
  const prev = settings;
  settings = { ...settings, ...patch };
  saveSettings(settings);
  applyVisualSettings();
  renderBar();

  const needsReload = (["skipComments", "strict", "syntax", "caret", "smoothCaret", "lineNumbers", "fontSize", "lines"] as const).some(
    (k) => prev[k] !== settings[k],
  );
  if (prev.mode !== settings.mode) {
    load(switchMode(prev.mode));
  } else if (prev.lang !== settings.lang || (prev.level !== settings.level && !inPool(current))) {
    load(randomUnit());
  } else if (needsReload && !showingResult) {
    // fonts may need a frame to apply the new size before measuring
    requestAnimationFrame(() => load(current));
  }
}

/* ---------- top bar ---------- */

function renderBar() {
  $("langs").innerHTML = LANGS.map(
    (l) => `<button data-lang="${l}" class="${settings.lang === l ? "on" : ""}">${LANG_LABEL[l]}</button>`,
  ).join("");
  $("levels").innerHTML = ([0, 1, 2, 3] as const)
    .map(
      (l) =>
        `<button data-level="${l}" class="${settings.level === l ? "on" : ""}">${l === 0 ? "all" : LEVEL_LABEL[l]}</button>`,
    )
    .join("");
  $("modes").innerHTML = (["file", "fragment", "weak"] as const)
    .map((m) => `<button data-mode="${m}" class="${settings.mode === m ? "on" : ""}" title="${MODE_HINT[m]}">${m}</button>`)
    .join("");
  $("tog-comments").classList.toggle("on", !settings.skipComments);
  $("tog-comments").title = settings.skipComments
    ? "comments are skipped: click to type them too"
    : "comments are typed: click to skip them";
  $("tog-strict").classList.toggle("on", settings.strict);
}

$("bar").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
  if (b.dataset.lang) update({ lang: b.dataset.lang as Settings["lang"] });
  else if (b.dataset.mode) update({ mode: b.dataset.mode as Mode });
  else if (b.dataset.level) update({ level: Number(b.dataset.level) as Settings["level"] });
  else if (b.id === "tog-comments") update({ skipComments: !settings.skipComments });
  else if (b.id === "tog-strict") update({ strict: !settings.strict });
});

/* ---------- snippet flow ---------- */

const MODE_HINT: Record<Mode, string> = {
  file: "whole program",
  fragment: "one function / statement at a time",
  weak: "fragments full of the keys you miss or type slowly",
};
const MAX_PLAUSIBLE_WPM = 300;
// weak mode needs some history before it can tell what is weak
const WEAK_MIN_STROKES = 300;

const inPool = (s: Snippet) => s.lang === settings.lang && (settings.level === 0 || s.level === settings.level);

/** Everything typeable in the current mode: files or their fragments. */
const units = (list: Snippet[] = snippets) => (settings.mode === "file" ? list : list.flatMap(fragmentsOf));

function findUnit(id: string): Snippet | undefined {
  const [file] = id.split("@");
  const s = snippets.find((x) => x.id === file);
  if (!s) return undefined;
  return id === file ? s : fragmentsOf(s).find((f) => f.id === id);
}

function candidates(): Snippet[] {
  let pool = units(snippets.filter(inPool));
  if (!pool.length) pool = units(snippets.filter((s) => s.lang === settings.lang));
  const fresh = pool.filter((s) => !recent.includes(s.id) && s.id !== current?.id);
  return fresh.length ? fresh : pool.filter((s) => s.id !== current?.id).length ? pool.filter((s) => s.id !== current?.id) : pool;
}

function randomUnit(): Snippet {
  const list = candidates();
  if (settings.mode === "weak") {
    const weak = weakPick(list);
    if (weak) return weak;
  }
  return list[Math.floor(Math.random() * list.length)];
}

/** Picks among the fragments that score worst against your key stats. */
function weakPick(list: Snippet[]): Snippet | null {
  const sc = makeScorer(loadKeyStats());
  if (sc.strokes < WEAK_MIN_STROKES) return null;
  const scored = list
    .map((u) => {
      const skip = buildSkipMask(u.code, tokenize(u.code, u.lang), settings.skipComments);
      return { u, w: textWeakness(u.code, skip, sc) };
    })
    .sort((a, b) => b.w - a.w)
    .slice(0, 10);
  // weighted, not argmax: otherwise the same fragment comes up every time
  const total = scored.reduce((a, x) => a + x.w * x.w + 1e-6, 0);
  let r = Math.random() * total;
  for (const x of scored) {
    r -= x.w * x.w + 1e-6;
    if (r <= 0) return x.u;
  }
  return scored[0]?.u ?? null;
}

/** Keep context when switching mode: file <-> fragments of the same file. */
function switchMode(prev: Mode): Snippet {
  if (!current) return randomUnit();
  const file = findUnit(current.parent ?? current.id)!;
  if (settings.mode === "file") return file;
  if (prev === "file" && settings.mode === "fragment") {
    const fr = fragmentsOf(file);
    return fr[Math.floor(Math.random() * fr.length)];
  }
  return randomUnit();
}

function renderTargets() {
  const el = $("targets");
  if (settings.mode !== "weak") {
    el.hidden = true;
    return;
  }
  const ks = loadKeyStats();
  const sc = makeScorer(ks);
  el.hidden = false;
  if (sc.strokes < WEAK_MIN_STROKES) {
    el.innerHTML = `collecting key stats <b>${sc.strokes}/${WEAK_MIN_STROKES}</b>`;
    return;
  }
  const keys = weakestChars(ks, sc);
  el.innerHTML = keys.length
    ? `targets ${keys.map((k) => `<kbd>${keyLabel(k).replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</kbd>`).join("")}`
    : "no weak keys yet";
}

function load(s: Snippet) {
  current = s;
  recent.push(s.id);
  if (recent.length > 8) recent.shift();
  showingResult = false;
  $("result").hidden = true;
  $("test").hidden = false;
  $("snippet-lang").textContent = LANG_LABEL[s.lang];
  $("snippet-title").textContent = s.title;
  $("snippet-part").textContent = s.part ? `› ${s.part}` : "";
  $("snippet-level").innerHTML = levelDots(s.level);
  $("snippet-level").title = LEVEL_LABEL[s.level];
  if (settings.lastSnippet !== s.id || settings.lang !== s.lang) {
    settings = { ...settings, lastSnippet: s.id, lang: s.lang };
    saveSettings(settings);
    renderBar();
  }
  renderTargets();
  history.replaceState(null, "", `#${s.id}`);
  view.load(s);
}

const restart = () => load(current);
const next = () => load(randomUnit());

view.onFinish = (eng) => {
  const timeMs = eng.endAt - eng.startAt;
  const r = computeResult(eng.strokes, eng.correct, timeMs);
  const prevBest = bestFor(current.id);
  const keys = runKeyStats(eng.strokes);
  // ignore near-empty runs and impossible speeds (scripts, stuck keys)
  if (r.strokes >= 10 && r.wpm <= MAX_PLAUSIBLE_WPM) {
    mergeKeyStats(keys);
    saveResult({
      snippet: current.id,
      title: displayTitle(current),
      mode: settings.mode,
      lang: current.lang,
      wpm: r.wpm,
      raw: r.raw,
      acc: r.acc,
      consistency: r.consistency,
      timeMs,
      date: Date.now(),
    });
  }
  showingResult = true;
  $("test").hidden = true;
  const el = $("result");
  el.hidden = false;
  renderResult(el, r, current, prevBest, keys);
};

$("result").addEventListener("click", (e) => {
  const act = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")?.dataset.act;
  if (act === "repeat") restart();
  else if (act === "next") next();
  else if (act === "pick") pick();
});

function pick() {
  openPicker(units(), current, settings.lang, (s) => {
    if (s === "random") next();
    else {
      if (s.lang !== settings.lang) settings = { ...settings, lang: s.lang };
      load(s);
    }
  });
}

$("snippet-btn").addEventListener("click", pick);
$("btn-settings").addEventListener("click", () =>
  openSettings(settings, update, () => {
    localStorage.removeItem("pt:results");
    clearKeyStats();
  }),
);
$("btn-stats").addEventListener("click", () => openStats(snippets));
$("logo").addEventListener("click", (e) => {
  e.preventDefault();
  next();
});

/* ---------- keyboard ---------- */

window.addEventListener("keydown", (e) => {
  const modal = activeModal();
  if (modal) {
    modal.key(e);
    return;
  }
  $("editor").classList.remove("blurred");

  if (e.key === "Escape") {
    e.preventDefault();
    pick();
    return;
  }
  if (e.key === "Tab") {
    e.preventDefault();
    restart();
    return;
  }
  if (e.key === "Enter" && e.shiftKey) {
    e.preventDefault();
    next();
    return;
  }
  if (showingResult) {
    if (e.key === "Enter") {
      e.preventDefault();
      next();
    }
    return;
  }
  view.key(e);
});

// buttons should never keep focus: space/enter must go to the typing test
document.addEventListener("mousedown", (e) => {
  if ((e.target as HTMLElement).closest("button")) e.preventDefault();
});

// leaving focus mode needs a real mouse move, not sub-pixel jitter
let mx = 0;
let my = 0;
window.addEventListener("mousemove", (e) => {
  if (Math.abs(e.clientX - mx) + Math.abs(e.clientY - my) > 6) {
    document.body.classList.remove("focus");
  }
  mx = e.clientX;
  my = e.clientY;
});

window.addEventListener("blur", () => $("editor").classList.add("blurred"));
window.addEventListener("focus", () => $("editor").classList.remove("blurred"));
$("editor").addEventListener("click", () => $("editor").classList.remove("blurred"));

/* ---------- boot ---------- */

applyVisualSettings();
renderBar();

// a saved/linked id must match the mode: a whole file is not a fragment
const fits = (u?: Snippet) => (u && (settings.mode === "file") === !u.part ? u : undefined);
const fromHash = fits(findUnit(decodeURIComponent(location.hash.slice(1))));
const last = settings.lastSnippet ? fits(findUnit(settings.lastSnippet)) : undefined;
// The code area is empty at boot, so nothing has requested the font yet:
// load it explicitly, otherwise the char width is measured on a fallback.
Promise.all(
  ['400 20px "JetBrains Mono"', 'italic 400 20px "JetBrains Mono"', '600 20px "JetBrains Mono"'].map((f) =>
    document.fonts.load(f).catch(() => []),
  ),
).then(() => {
  load(fromHash ?? last ?? randomUnit());
  if (!document.hasFocus()) $("editor").classList.add("blurred");
});
document.fonts.addEventListener("loadingdone", () => current && view.relayout());
