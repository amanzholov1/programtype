import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/400-italic.css";
import "@fontsource/jetbrains-mono/600.css";
import "./styles.css";

import { allSnippets, LANG_LABEL, LANGS, LEVEL_LABEL, type Snippet } from "./snippets";
import { computeResult } from "./stats";
import { bestFor, loadSettings, saveResult, saveSettings, type Settings } from "./storage";
import { applyTheme } from "./themes";
import { TypingView } from "./typing";
import { activeModal, levelDots, openPicker, openSettings, openStats, renderResult } from "./ui";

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
  if (prev.lang !== settings.lang || (prev.level !== settings.level && !inPool(current))) {
    load(randomSnippet());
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
  $("tog-comments").classList.toggle("on", !settings.skipComments);
  $("tog-comments").textContent = settings.skipComments ? "comments: skip" : "comments: type";
  $("tog-strict").classList.toggle("on", settings.strict);
}

$("bar").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
  if (b.dataset.lang) update({ lang: b.dataset.lang as Settings["lang"] });
  else if (b.dataset.level) update({ level: Number(b.dataset.level) as Settings["level"] });
  else if (b.id === "tog-comments") update({ skipComments: !settings.skipComments });
  else if (b.id === "tog-strict") update({ strict: !settings.strict });
});

/* ---------- snippet flow ---------- */

const inPool = (s: Snippet) => s.lang === settings.lang && (settings.level === 0 || s.level === settings.level);

function randomSnippet(): Snippet {
  let pool = snippets.filter(inPool);
  if (!pool.length) pool = snippets.filter((s) => s.lang === settings.lang);
  const fresh = pool.filter((s) => !recent.includes(s.id) && s.id !== current?.id);
  const from = fresh.length ? fresh : pool.filter((s) => s.id !== current?.id);
  const list = from.length ? from : pool;
  return list[Math.floor(Math.random() * list.length)];
}

function load(s: Snippet) {
  current = s;
  recent.push(s.id);
  if (recent.length > 5) recent.shift();
  showingResult = false;
  $("result").hidden = true;
  $("test").hidden = false;
  $("snippet-lang").textContent = LANG_LABEL[s.lang];
  $("snippet-title").textContent = s.title;
  $("snippet-level").innerHTML = levelDots(s.level);
  $("snippet-level").title = LEVEL_LABEL[s.level];
  if (settings.lastSnippet !== s.id || settings.lang !== s.lang) {
    settings = { ...settings, lastSnippet: s.id, lang: s.lang };
    saveSettings(settings);
    renderBar();
  }
  history.replaceState(null, "", `#${s.id}`);
  view.load(s);
}

const restart = () => load(current);
const next = () => load(randomSnippet());

view.onFinish = (eng) => {
  const timeMs = eng.endAt - eng.startAt;
  const r = computeResult(eng.strokes, eng.correct, timeMs);
  const prevBest = bestFor(current.id);
  // ignore accidental/abandoned runs that are basically empty
  if (r.strokes >= 10) {
    saveResult({
      snippet: current.id,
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
  renderResult(el, r, current, prevBest);
};

$("result").addEventListener("click", (e) => {
  const act = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")?.dataset.act;
  if (act === "repeat") restart();
  else if (act === "next") next();
  else if (act === "pick") pick();
});

function pick() {
  openPicker(snippets, current, settings.lang, (s) => {
    if (s === "random") next();
    else {
      if (s.lang !== settings.lang) settings = { ...settings, lang: s.lang };
      load(s);
    }
  });
}

$("snippet-btn").addEventListener("click", pick);
$("btn-settings").addEventListener("click", () =>
  openSettings(settings, update, () => localStorage.removeItem("pt:results")),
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

const fromHash = snippets.find((s) => s.id === decodeURIComponent(location.hash.slice(1)));
const last = snippets.find((s) => s.id === settings.lastSnippet);
// The code area is empty at boot, so nothing has requested the font yet:
// load it explicitly, otherwise the char width is measured on a fallback.
Promise.all(
  ['400 20px "JetBrains Mono"', 'italic 400 20px "JetBrains Mono"', '600 20px "JetBrains Mono"'].map((f) =>
    document.fonts.load(f).catch(() => []),
  ),
).then(() => {
  load(fromHash ?? last ?? randomSnippet());
  if (!document.hasFocus()) $("editor").classList.add("blurred");
});
document.fonts.addEventListener("loadingdone", () => current && view.relayout());
