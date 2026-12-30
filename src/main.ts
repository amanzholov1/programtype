import { applyFont, FONT_SIZES, FONTS } from "./fonts";
import "./styles.css";

import { DRILL_KINDS, KEY_GROUPS, makeDrill, usesWordList, type DrillKind } from "./drills";
import { loadWordList, WORD_LISTS, wordListLabel, type WordList } from "./wordlist";
import { buildSkipMask, type InputEvent } from "./engine";
import { fragmentsOf } from "./fragments";
import { tokenize } from "./highlight";
import { applyStatic, setUiLang, t, UI_LANG_LABEL, UI_LANGS } from "./i18n";
import {
  clearKeyStats,
  keyLabel,
  loadKeyStats,
  makeScorer,
  mergeKeyStats,
  runKeyStats,
  textWeakness,
  weakestChars,
  type KeyStats,
} from "./keystats";
import { allSnippets, displayTitle, LANG_LABEL, LANGS, type Snippet } from "./snippets";
import { codeFor, recaseSql } from "./sqlcase";
import { computeResult, type Result } from "./stats";
import { bestFor, CARET_GLIDES, DEFAULTS, loadSettings, saveResult, saveSettings, type CodeMode, type Mode, type Settings } from "./storage";
import { openStats } from "./statsview";
import { applyTheme, themeOf, THEMES } from "./themes";
import { isTouch, setupIme } from "./ime";
import { TypingView } from "./typing";
import { FINGER_KEYS, isIso, isMac, OnScreenKeyboard, type Finger } from "./keyboard";
import { activeModal, levelDots, openCharPicker, openPalette, openPicker, openSettings, renderResult, type Command } from "./ui";

const $ = (id: string) => document.getElementById(id)!;
const editorEl = $("editor");

let settings: Settings = loadSettings();
const snippets = allSnippets();
// Phones: font size is capped at 15px. Everywhere: the line count is capped so
// the code (and any keyboard, on-screen or the phone's own) fits the window
// without scrolling; see fitLines(). Saved settings are never touched.
const narrow = () => matchMedia("(max-width: 640px)").matches;
let fitCap = Infinity;
const effective = (): Settings =>
  narrow()
    ? { ...settings, fontSize: Math.min(settings.fontSize, 15), lines: Math.max(4, Math.min(settings.lines, fitCap)) }
    : { ...settings, lines: Math.max(4, Math.min(settings.lines, fitCap)) };
const view = new TypingView(effective);
let current: Snippet;
let showingResult = false;
const recent: string[] = [];

interface LastRun {
  snippet: Snippet;
  result: Result;
  keys: KeyStats;
  prevBest: number;
  events: InputEvent[];
}
let lastRun: LastRun | null = null;

const MODES: CodeMode[] = ["file", "fragment", "weak"];
const drillOpts = () => ({ chars: settings.trainChars, group: settings.keysGroup, list: settings.wordList, focus: settings.wordFocus });
/** Leave the train area for the code mode used last. */
const toCode = (): Partial<Settings> => (settings.mode === "drill" ? { mode: settings.codeMode } : {});
const modeHint = (m: Mode) => t(`modeHint.${m}`);
const levelName = (l: 0 | 1 | 2 | 3) => t(l ? `level.${l}` : "level.all");
/** Drills have no file title: build a translated one. */
const titleOf = (s: Snippet) => (s.drill ? t("drill.title", { kind: t(`drill.${s.id.slice(6) as DrillKind}`) }) : s.title);
const MAX_PLAUSIBLE_WPM = 300;
// weak mode needs some history before it can tell what is weak
const WEAK_MIN_STROKES = 300;

/* ---------- settings ---------- */

function applyVisualSettings() {
  applyTheme(settings.theme);
  const root = document.documentElement.style;
  const eff = effective();
  root.setProperty("--fs", `${eff.fontSize}px`);
  root.setProperty("--lines", String(eff.lines));
  document.body.classList.toggle("zen", settings.zen);
  document.body.classList.toggle("with-kb", settings.keyboard);
  kb.setLayout(settings.kbLayout, fingerName);
  if (settings.keyboard) kb.next(view.expected);
}

function update(patch: Partial<Settings>) {
  const prev = settings;
  settings = { ...settings, ...patch };
  if (patch.mode && patch.mode !== "drill") settings.codeMode = patch.mode;
  // remember the last theme of each kind for the light/dark toggle
  if (patch.theme) settings[themeOf(patch.theme).light ? "lightTheme" : "darkTheme"] = patch.theme;
  saveSettings(settings);
  // the UI language is state too: an open modal re-renders right now and must
  // already speak the new language (the page's own strings follow in redraw)
  if (prev.uiLang !== settings.uiLang) setUiLang(settings.uiLang);
  // state changes now (open modals read it right away); the page redraw crossfades
  smoothly(() => redraw(prev));
}

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
/** Crossfade a page change (theme, area, keyboard, …) with the View Transitions API.
 *  Never mid-run: the snapshot would freeze the code under the caret for a moment. */
function smoothly(fn: () => void) {
  const midRun = !showingResult && view.engine?.started && !view.engine.done;
  if (!document.startViewTransition || reducedMotion.matches || midRun) return fn();
  document.startViewTransition(fn);
}

function redraw(prev: Settings) {
  applyVisualSettings();
  if (prev.uiLang !== settings.uiLang) applyLanguage();
  renderBar();

  if (prev.font !== settings.font) {
    // measure only after the new font's faces are in
    applyFont(settings.font).then(() => (showingResult ? view.relayout() : load(current)));
    return;
  }
  const needsReload = (["skipComments", "strict", "syntax", "caret", "smoothCaret", "lineNumbers", "fontSize", "lines", "sqlCase"] as const).some(
    (k) => prev[k] !== settings[k],
  );
  if (prev.mode !== settings.mode) {
    load(switchMode(prev.mode));
  } else if (
    settings.mode === "drill" &&
    (prev.drill !== settings.drill ||
      prev.keysGroup !== settings.keysGroup ||
      prev.trainChars !== settings.trainChars ||
      prev.wordList !== settings.wordList ||
      prev.wordFocus !== settings.wordFocus)
  ) {
    load(makeDrill(settings.drill, drillOpts()));
  } else if (prev.lang !== settings.lang || (prev.level !== settings.level && !inPool(current))) {
    load(randomUnit());
  } else if (needsReload && !showingResult) {
    // fonts may need a frame to apply the new size before measuring
    requestAnimationFrame(() => load(current));
  }
  if (prev.keyboard !== settings.keyboard || prev.fontSize !== settings.fontSize || prev.lines !== settings.lines)
    requestAnimationFrame(fitLines);
}

/* ---------- fit to window ---------- */

/** Largest line count that fits the window with everything else on screen.
 *  Only ever lowers the user's choice; never touches saved settings. */
function fitLines() {
  // phones too: lines fill the screen, and shrink when the on-screen keyboard
  // opens (the viewport resizes, see interactive-widget in index.html)
  if (showingResult || !current) return;
  const editor = $("editor");
  const main = document.querySelector("main") as HTMLElement;
  const test = $("test");
  const cs = getComputedStyle(main);
  // space main has left over (it is the 1fr row) minus any page overflow
  const spare = main.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - test.offsetHeight;
  const free = spare - (document.documentElement.scrollHeight - document.documentElement.clientHeight);
  const lh = effective().fontSize * 1.75;
  const cap = Math.floor((editor.offsetHeight + free) / lh);
  const next = cap >= settings.lines ? Infinity : cap;
  if (next === fitCap) return;
  fitCap = next;
  applyVisualSettings();
  view.relayout();
}

/* ---------- on-screen keyboard ---------- */

const kb = new OnScreenKeyboard($("kb"));
const fingerName = (f: Finger) => t(`finger.${FINGER_KEYS[f]}`);
let pressedCode = "";
view.onStep = (error) => {
  if (!settings.keyboard) return;
  if (pressedCode) kb.press(pressedCode, !error);
  pressedCode = "";
  kb.next(view.expected);
};

/** Re-renders every translated piece of UI after a language switch. */
function applyLanguage() {
  setUiLang(settings.uiLang);
  applyStatic();
  if (current) {
    $("snippet-title").textContent = titleOf(current);
    $("snippet-level").title = levelName(current.level);
    $("snippet-lang").textContent = current.drill ? t("drill.lang") : LANG_LABEL[current.lang];
    renderTargets();
  }
  if (showingResult) showResult();
  touchHint();
}

/* ---------- top bar ---------- */

function renderBar() {
  const drill = settings.mode === "drill";
  $("area").innerHTML = (["code", "train"] as const)
    .map((a) => `<button data-area="${a}" class="${(a === "train") === drill ? "on" : ""}" title="${t(`area.${a}Hint`)}">${t(`area.${a}`)}</button>`)
    .join("");
  for (const id of ["langs", "levels", "modes", "code-togs", "sep-levels"]) $(id).hidden = drill;
  const opts = $("train-opts");
  opts.hidden = !drill || settings.drill === "sentences" || settings.drill === "digits";
  // no options to separate: drop the separator too (no "| |" in the bar)
  $("sep-modes").hidden = drill && opts.hidden;
  const n = settings.trainChars.length;
  opts.innerHTML =
    (settings.drill === "keys"
      ? KEY_GROUPS.map((g) => `<button data-group="${g}" class="${settings.keysGroup === g ? "on" : ""}">${t("train.group", { n: g })}</button>`).join("") +
        `<span class="sep"></span>`
      : "") +
    (usesWordList(settings.drill)
      ? WORD_LISTS.map(
          (l) => `<button data-list="${l}" class="${settings.wordList === l ? "on" : ""}" title="${t("train.listHint")}">${wordListLabel(l)}</button>`,
        ).join("") + `<span class="sep"></span>`
      : "") +
    (settings.drill === "words"
      ? `<button id="train-focus" class="${settings.wordFocus ? "on" : ""}">${
          settings.wordFocus ? t("train.focus", { chars: escHtml(settings.wordFocus) }) : t("train.focusNone")
        }</button>`
      : `<button id="train-chars" class="${n ? "on" : ""}">${n ? t("train.chars", { n }) : t("train.charsAll")}</button>`);
  $("langs").innerHTML = LANGS.map(
    (l) => `<button data-lang="${l}" class="${settings.lang === l && !drill ? "on" : ""}">${LANG_LABEL[l]}</button>`,
  ).join("");
  $("levels").hidden = drill;
  $("levels").innerHTML = ([0, 1, 2, 3] as const)
    .map(
      (l) =>
        `<button data-level="${l}" class="${settings.level === l ? "on" : ""}">${levelName(l)}</button>`,
    )
    .join("");
  $("drills").hidden = !drill;
  $("drills").innerHTML = DRILL_KINDS.map(
    (d) => `<button data-drill="${d}" class="${settings.drill === d ? "on" : ""}" title="${t(`drillHint.${d}`)}">${t(`drill.${d}`)}</button>`,
  ).join("");
  $("modes").innerHTML = MODES.map(
    (m) => `<button data-mode="${m}" class="${settings.mode === m ? "on" : ""}" title="${modeHint(m)}">${t(`mode.${m}`)}</button>`,
  ).join("");
  $("tog-comments").classList.toggle("on", !settings.skipComments);
  $("tog-comments").title = t(settings.skipComments ? "bar.commentsSkip" : "bar.commentsType");
  $("tog-strict").classList.toggle("on", settings.strict);
  // keyword case only matters for SQL
  $("tog-case").hidden = drill || settings.lang !== "sql";
  $("tog-case").textContent = settings.sqlCase === "lower" ? "select" : "SELECT";
  $("tog-case").title = t("bar.case", { mode: settings.sqlCase });
  $("fs-val").textContent = String(effective().fontSize);
}

// header: the code / train switch and the options bar
$("top").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
  if (b.dataset.lang) {
    // picking a language leaves the drill: drills have no language
    update({ lang: b.dataset.lang as Settings["lang"], ...toCode() });
  } else if (b.dataset.area) update(b.dataset.area === "train" ? { mode: "drill" } : toCode());
  else if (b.dataset.group) update({ keysGroup: Number(b.dataset.group) as Settings["keysGroup"] });
  else if (b.id === "train-chars") openCharPicker(() => settings.trainChars, (chars) => update({ trainChars: chars }));
  else if (b.id === "train-focus") openCharPicker(() => settings.wordFocus, (chars) => update({ wordFocus: chars }), "letters");
  else if (b.dataset.list) update({ wordList: Number(b.dataset.list) as WordList });
  else if (b.id === "fs-dec") update({ fontSize: stepSize(-1) });
  else if (b.id === "fs-inc") update({ fontSize: stepSize(1) });
  else if (b.dataset.mode) update({ mode: b.dataset.mode as Mode });
  else if (b.dataset.drill) update({ drill: b.dataset.drill as DrillKind });
  else if (b.dataset.level) update({ level: Number(b.dataset.level) as Settings["level"] });
  else if (b.id === "tog-comments") update({ skipComments: !settings.skipComments });
  else if (b.id === "tog-strict") update({ strict: !settings.strict });
  else if (b.id === "tog-case") update({ sqlCase: settings.sqlCase === "lower" ? "upper" : "lower" });
});

/* ---------- snippet flow ---------- */

const inPool = (s: Snippet) => s.lang === settings.lang && (settings.level === 0 || s.level === settings.level);

/** Everything typeable in the current mode: files or their fragments. */
const units = (list: Snippet[] = snippets) => (settings.mode === "file" ? list : list.flatMap(fragmentsOf));

function findUnit(id: string): Snippet | undefined {
  if (id.startsWith("drill/")) {
    const kind = id.slice(6) as DrillKind;
    return DRILL_KINDS.includes(kind) ? makeDrill(kind, drillOpts()) : undefined;
  }
  const [file] = id.split("@");
  const s = snippets.find((x) => x.id === file);
  if (!s) return undefined;
  return id === file ? s : fragmentsOf(s).find((f) => f.id === id);
}

function candidates(): Snippet[] {
  let pool = units(snippets.filter(inPool));
  if (!pool.length) pool = units(snippets.filter((s) => s.lang === settings.lang));
  const fresh = pool.filter((s) => !recent.includes(s.id) && s.id !== current?.id);
  if (fresh.length) return fresh;
  const notCurrent = pool.filter((s) => s.id !== current?.id);
  return notCurrent.length ? notCurrent : pool;
}

function randomUnit(): Snippet {
  if (settings.mode === "drill") return makeDrill(settings.drill, drillOpts());
  const list = candidates();
  if (settings.mode === "weak") {
    const weak = weakPick(list);
    if (weak) return weak;
  }
  return list[Math.floor(Math.random() * list.length)];
}

// What the user would type for a unit (text + skip mask) only changes with
// these settings, so weak mode tokenizes each fragment once, not per pick.
const typedCache = new Map<string, { code: string; skip: Uint8Array }>();
function typedOf(u: Snippet) {
  const key = `${u.id}|${settings.sqlCase}|${settings.skipComments}`;
  let v = typedCache.get(key);
  if (!v) {
    const code = codeFor(u, settings.sqlCase);
    v = { code, skip: buildSkipMask(code, tokenize(code, u.lang), settings.skipComments) };
    typedCache.set(key, v);
  }
  return v;
}

/** Picks among the fragments that score worst against your key stats. */
function weakPick(list: Snippet[]): Snippet | null {
  const sc = makeScorer(loadKeyStats());
  if (sc.strokes < WEAK_MIN_STROKES) return null;
  const scored = list
    .map((u) => {
      const { code, skip } = typedOf(u);
      return { u, w: textWeakness(code, skip, sc) };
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
  if (settings.mode === "drill") return makeDrill(settings.drill, drillOpts());
  if (!current || current.drill) return randomUnit();
  const file = findUnit(current.parent ?? current.id)!;
  if (settings.mode === "file") return file;
  if (prev === "file" && settings.mode === "fragment") {
    const fr = fragmentsOf(file);
    return fr[Math.floor(Math.random() * fr.length)];
  }
  return randomUnit();
}

const escHtml = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

function renderTargets() {
  const el = $("targets");
  if (settings.mode !== "weak" && settings.mode !== "drill") {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  if (settings.mode === "drill" && settings.drill === "keys") {
    el.textContent = t("test.slow");
    return;
  }
  if (settings.mode === "drill" && settings.drill === "sentences") {
    el.hidden = true;
    return;
  }
  const ks = loadKeyStats();
  const sc = makeScorer(ks);
  if (sc.strokes < WEAK_MIN_STROKES) {
    const vars = { n: sc.strokes, max: WEAK_MIN_STROKES };
    el.innerHTML = t(settings.mode === "drill" ? "targets.random" : "targets.collecting", vars);
    return;
  }
  const keys = weakestChars(ks, sc);
  el.innerHTML = keys.length
    ? `${t("targets.label")} ${keys.map((k) => `<kbd>${escHtml(keyLabel(k))}</kbd>`).join("")}`
    : t("targets.none");
}

function showTest() {
  showingResult = false;
  $("result").hidden = true;
  $("test").hidden = false;
}

function load(s: Snippet) {
  current = s;
  recent.push(s.id);
  if (recent.length > 8) recent.shift();
  showTest();
  $("snippet-lang").textContent = s.drill ? t("drill.lang") : LANG_LABEL[s.lang];
  $("snippet-title").textContent = titleOf(s);
  const part = s.part && s.lang === "sql" && settings.sqlCase === "lower" ? recaseSql(s.part, "lower") : s.part;
  $("snippet-part").textContent = part ? `› ${part}` : "";
  $("snippet-level").innerHTML = s.drill ? "" : levelDots(s.level);
  $("snippet-level").title = levelName(s.level);
  if (settings.lastSnippet !== s.id || (!s.drill && settings.lang !== s.lang)) {
    settings = { ...settings, lastSnippet: s.id, ...(s.drill ? {} : { lang: s.lang }) };
    saveSettings(settings);
    renderBar();
  }
  renderTargets();
  history.replaceState(null, "", `#${s.id}`);
  view.load(s);
  requestAnimationFrame(fitLines);
  // built before the word list arrived: swap in a real run as soon as it is in
  if (s.tags.includes("fallback"))
    loadWordList().then(() => {
      if (current === s && !view.engine.started) load(makeDrill(s.id.slice(6) as DrillKind, drillOpts()));
    });
}

const restart = () => load(current);
const next = () => load(randomUnit());

function showResult() {
  if (!lastRun) return;
  showingResult = true;
  $("test").hidden = true;
  const el = $("result");
  el.hidden = false;
  renderResult(el, lastRun.result, lastRun.snippet, lastRun.prevBest, lastRun.keys);
}

function replay() {
  if (!lastRun) return;
  showTest();
  view.replay(lastRun.snippet, lastRun.events);
}

function stopReplay() {
  view.stopReplay();
  showResult();
}

view.onFinish = (eng) => {
  if (view.replaying) {
    // let the last keystroke land before going back to the result
    setTimeout(stopReplay, 450);
    return;
  }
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
      drill: current.drill,
      lang: current.lang,
      wpm: r.wpm,
      raw: r.raw,
      acc: r.acc,
      consistency: r.consistency,
      timeMs,
      date: Date.now(),
    });
  }
  lastRun = { snippet: current, result: r, keys, prevBest, events: eng.events.slice() };
  showResult();
};

$("result").addEventListener("click", (e) => {
  const act = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")?.dataset.act;
  if (act === "repeat") restart();
  else if (act === "next") next();
  else if (act === "pick") pick();
  else if (act === "replay") replay();
});

function pick() {
  // in the train area the title button picks a trainer, it must not leave the area
  if (settings.mode === "drill") {
    openPalette([
      ...DRILL_KINDS.map((d) => ({
        label: t(`drill.${d}`),
        hint: t(`drillHint.${d}`),
        active: settings.drill === d,
        run: () => (settings.drill === d ? restart() : update({ drill: d })),
      })),
      { label: `${t("cmd.area")}: ${t("area.code")}`, hint: t("area.codeHint"), run: () => update(toCode()) },
    ]);
    return;
  }
  openPicker(units(), current, settings.lang, (s) => {
    if (s === "random") next();
    else {
      if (s.lang !== settings.lang) settings = { ...settings, lang: s.lang };
      load(s);
    }
  });
}

const resetStats = () => {
  localStorage.removeItem("pt:results");
  clearKeyStats();
};
const settingsModal = () => openSettings(() => settings, update, resetStats);

$("snippet-btn").addEventListener("click", pick);
$("btn-settings").addEventListener("click", settingsModal);
$("btn-theme").addEventListener("click", toggleTheme);
$("btn-kb").addEventListener("click", () => update({ keyboard: !settings.keyboard }));
$("btn-zen").addEventListener("click", () => update({ zen: true }));
$("zen-exit").addEventListener("click", () => update({ zen: false }));

/** Sun / moon button: jump to the last used theme of the other kind. */
function toggleTheme() {
  const light = themeOf(settings.theme).light;
  const target = light ? settings.darkTheme : settings.lightTheme;
  // a stale name (theme renamed) falls back to the jetbrains pair
  const ok = THEMES.some((x) => x.name === target && !!x.light === !light);
  update({ theme: ok ? target : light ? DEFAULTS.darkTheme : DEFAULTS.lightTheme });
}
$("btn-stats").addEventListener("click", () => openStats(snippets));
$("btn-palette").addEventListener("click", palette);
$("logo").addEventListener("click", (e) => {
  e.preventDefault();
  next();
});

/* ---------- command palette ---------- */

function commands(): Command[] {
  const onOff = (v: boolean) => t(v ? "opt.on" : "opt.off");
  const c: Command[] = [
    { label: t("cmd.restart"), hint: "esc", run: restart },
    { label: t("cmd.next"), hint: "shift + enter", run: next },
    { label: t("cmd.choose"), hint: "ctrl + o", run: pick },
  ];
  if (lastRun) c.push({ label: t("cmd.replay"), hint: t("cmd.replayHint"), run: replay });
  c.push({ label: t("cmd.keyboard"), hint: onOff(settings.keyboard), run: () => update({ keyboard: !settings.keyboard }) });
  c.push({ label: t("cmd.zen"), hint: onOff(settings.zen), run: () => update({ zen: !settings.zen }) });
  for (const m of MODES)
    c.push({ label: `${t("cmd.mode")}: ${t(`mode.${m}`)}`, hint: modeHint(m), active: settings.mode === m, run: () => update({ mode: m }) });
  c.push(
    { label: `${t("cmd.area")}: ${t("area.code")}`, hint: t("area.codeHint"), active: settings.mode !== "drill", run: () => update(toCode()) },
    { label: `${t("cmd.area")}: ${t("area.train")}`, hint: t("area.trainHint"), active: settings.mode === "drill", run: () => update({ mode: "drill" }) },
  );
  for (const d of DRILL_KINDS)
    c.push({
      label: `${t("cmd.drill")}: ${t(`drill.${d}`)}`,
      active: settings.mode === "drill" && settings.drill === d,
      run: () => update({ mode: "drill", drill: d }),
    });
  for (const l of LANGS)
    c.push({
      label: `${t("cmd.language")}: ${LANG_LABEL[l]}`,
      active: settings.mode !== "drill" && settings.lang === l,
      run: () => update({ lang: l, ...toCode() }),
    });
  for (const lv of [0, 1, 2, 3] as const)
    c.push({ label: `${t("cmd.level")}: ${levelName(lv)}`, active: settings.level === lv, run: () => update({ level: lv }) });
  c.push(
    { label: t("cmd.skipComments"), hint: onOff(settings.skipComments), run: () => update({ skipComments: !settings.skipComments }) },
    { label: t("cmd.strict"), hint: onOff(settings.strict), run: () => update({ strict: !settings.strict }) },
    { label: t("cmd.sqlLower"), active: settings.sqlCase === "lower", run: () => update({ sqlCase: "lower" }) },
    { label: t("cmd.sqlUpper"), active: settings.sqlCase === "upper", run: () => update({ sqlCase: "upper" }) },
    { label: t("cmd.syntax"), hint: onOff(settings.syntax), run: () => update({ syntax: !settings.syntax }) },
    { label: t("cmd.lineNumbers"), hint: onOff(settings.lineNumbers), run: () => update({ lineNumbers: !settings.lineNumbers }) },
    { label: t("cmd.bigger"), hint: `${settings.fontSize}px`, run: () => update({ fontSize: stepSize(1) }) },
    { label: t("cmd.smaller"), hint: `${settings.fontSize}px`, run: () => update({ fontSize: stepSize(-1) }) },
  );
  for (const snd of ["off", "click", "thock"] as const)
    c.push({ label: `${t("cmd.sound")}: ${t(`opt.${snd}`)}`, active: settings.sound === snd, run: () => update({ sound: snd }) });
  for (const g of CARET_GLIDES)
    c.push({ label: `${t("cmd.smoothCaret")}: ${t(`opt.${g}`)}`, active: settings.smoothCaret === g, run: () => update({ smoothCaret: g }) });
  for (const car of ["line", "block", "underline"] as const)
    c.push({ label: `${t("cmd.caret")}: ${t(`opt.${car}`)}`, active: settings.caret === car, run: () => update({ caret: car }) });
  c.push({ label: t("cmd.toggleTheme"), hint: themeOf(settings.theme).light ? t("opt.dark") : t("opt.light"), run: toggleTheme });
  for (const theme of THEMES)
    c.push({ label: `${t("cmd.theme")}: ${theme.name}`, active: settings.theme === theme.name, swatch: theme.accent, run: () => update({ theme: theme.name }) });
  for (const f of FONTS)
    c.push({ label: `${t("cmd.font")}: ${f.name}`, active: settings.font === f.id, run: () => update({ font: f.id }) });
  for (const l of UI_LANGS)
    c.push({ label: `${t("cmd.uiLang")}: ${UI_LANG_LABEL[l]}`, active: settings.uiLang === l, run: () => update({ uiLang: l }) });
  c.push(
    { label: t("cmd.stats"), run: () => openStats(snippets) },
    { label: t("cmd.settings"), run: settingsModal },
  );
  return c;
}

function stepSize(dir: 1 | -1): number {
  const i = FONT_SIZES.indexOf(settings.fontSize);
  const at = i < 0 ? FONT_SIZES.findIndex((v) => v >= settings.fontSize) : i;
  return FONT_SIZES[Math.min(FONT_SIZES.length - 1, Math.max(0, at + dir))];
}

function palette() {
  openPalette(commands());
}

/* ---------- layout hint ---------- */

let toastTimer = 0;
let lastToast = 0;
function toast(html: string) {
  const now = performance.now();
  if (now - lastToast < 2500) return;
  lastToast = now;
  const el = $("toast");
  el.innerHTML = html;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove("show"), 2600);
}
view.onForeignLayout = () => toast(t("toast.layout"));

/* ---------- keyboard ---------- */

window.addEventListener("keydown", (e) => {
  const modal = activeModal();
  if (modal) {
    modal.key(e);
    return;
  }
  // checked first: classList.remove on every key would invalidate style
  if (editorEl.classList.contains("blurred")) editorEl.classList.remove("blurred");
  pressedCode = e.code;
  // only ISO boards have this key: switch the drawn keyboard to match
  if (e.code === "IntlBackslash" && !isIso(settings.kbLayout)) {
    update({ kbLayout: isMac(settings.kbLayout) ? "mac-iso" : "iso" });
    if (settings.keyboard) toast(t("toast.iso"));
  }

  if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K" || e.code === "KeyK")) {
    e.preventDefault();
    palette();
    return;
  }
  if (view.replaying) {
    // any key ends a replay
    if (!["Shift", "Control", "Alt", "Meta"].includes(e.key)) {
      e.preventDefault();
      stopReplay();
    }
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    restart();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && (e.key === "o" || e.key === "O" || e.code === "KeyO")) {
    e.preventDefault();
    pick();
    return;
  }
  // Tab does nothing: when typing code the hand reaches for it by habit
  if (e.key === "Tab") {
    e.preventDefault();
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
    } else if (e.key === "r" || e.code === "KeyR") {
      e.preventDefault();
      replay();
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
  if (Math.abs(e.clientX - mx) + Math.abs(e.clientY - my) > 6) view.leaveFocus();
  mx = e.clientX;
  my = e.clientY;
});

/* ---------- touch devices ---------- */

const ime = $("ime") as HTMLTextAreaElement;
setupIme(ime, {
  char: (c) => view.typeChar(c),
  backspace: (word) => view.typeBackspace(word),
  active: () => !showingResult && !activeModal() && view.accepting,
});
const focusIme = () => ime.focus({ preventScroll: true });

// On touch the editor is "blurred" until the hidden field has focus,
// because only then is the keyboard open.
const touchHint = () => {
  if (!isTouch()) return;
  $("blur-hint").textContent = t("test.tap");
  $("editor").classList.toggle("blurred", document.activeElement !== ime);
};
ime.addEventListener("focus", () => {
  touchHint();
  // keep the code visible above the keyboard once it slides in
  if (isTouch()) setTimeout(() => $("editor").scrollIntoView({ block: "start", behavior: "smooth" }), 250);
});
ime.addEventListener("blur", touchHint);

$("touch-bar").addEventListener("click", (e) => {
  const act = (e.target as HTMLElement).closest<HTMLElement>("[data-touch]")?.dataset.touch;
  const hadKeyboard = document.activeElement === ime;
  if (act === "restart") restart();
  else if (act === "next") next();
  else if (act === "pick") return pick();
  if (hadKeyboard) focusIme(); // still inside the tap gesture: keyboard stays open
});

// focus mode hides the header; with no mouse, any touch outside the code
// brings it back
window.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "mouse" && !(e.target as HTMLElement).closest("#editor")) view.leaveFocus();
});

window.addEventListener("blur", () => !isTouch() && $("editor").classList.add("blurred"));
window.addEventListener("focus", () => !isTouch() && $("editor").classList.remove("blurred"));
$("editor").addEventListener("click", () => {
  $("editor").classList.remove("blurred");
  focusIme();
});

/* ---------- boot ---------- */

setUiLang(settings.uiLang);
applyStatic();
applyVisualSettings();
renderBar();

// a saved/linked id must match the mode: a whole file is not a fragment
const fits = (u?: Snippet) => {
  if (!u) return undefined;
  if (settings.mode === "drill") return u.drill ? u : undefined;
  return !u.drill && (settings.mode === "file") === !u.part ? u : undefined;
};
const fromHash = fits(findUnit(decodeURIComponent(location.hash.slice(1))));
const last = settings.lastSnippet ? fits(findUnit(settings.lastSnippet)) : undefined;
// The code area is empty at boot, so nothing has requested the font yet:
// load it explicitly, otherwise the char width is measured on a fallback.
applyFont(settings.font).then(() => {
  load(fromHash ?? last ?? randomUnit());
  // time from navigation to the first snippet on screen (devtools: Performance)
  performance.mark("pt:ready");
  if (isTouch()) touchHint();
  else if (!document.hasFocus()) $("editor").classList.add("blurred");
});
document.fonts.addEventListener("loadingdone", () => current && view.relayout());
let resizeRaf = 0;
let wasNarrow = narrow();
window.addEventListener("resize", () => {
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => {
    if (narrow() !== wasNarrow) {
      // crossed the phone breakpoint (rotation, or devtools docked by F12):
      // size limits changed. Only re-measure: a reload would wipe the run.
      wasNarrow = narrow();
      applyVisualSettings();
    }
    if (current) view.relayout();
    fitLines();
  });
});
