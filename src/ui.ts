import { bigramLabel, errRate, keyLabel, type KeyStats } from "./keystats";
import { displayTitle, LANG_LABEL, LANGS, type Lang, type Snippet } from "./snippets";
import type { Result } from "./stats";
import { FONT_SIZES, FONTS, LINE_COUNTS, loadAllFontCss } from "./fonts";
import { t, UI_LANG_LABEL, UI_LANGS } from "./i18n";
import { THEMES } from "./themes";
import { KB_LAYOUT_LABEL, KB_LAYOUTS } from "./keyboard";
import { ALL_SYMBOLS, LETTERS } from "./drills";
import { bestMap, CARET_GLIDES, type Settings } from "./storage";

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export const levelDots = (l: number) =>
  [1, 2, 3].map((i) => `<i class="${i <= l ? "on" : ""}"></i>`).join("");

export const fmtTime = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
};

/* ---------------- result ---------------- */

// ---- result chart ----
// Drawn in real pixels (re-drawn on resize) so text never stretches.

const CHART_H = 200;

/** Round axis step so ticks read 0 / 20 / 40, never 0 / 18 / 35. */
function niceMax(v: number): { max: number; step: number } {
  const raw = Math.max(v, 10) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw)!;
  return { max: Math.ceil(v / step) * step || step * 4, step };
}

/** Monotone cubic through the points: smooth, never overshoots below 0. */
function smooth(xs: number[], ys: number[]): string {
  const n = xs.length;
  if (n < 3) return xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)},${ys[i].toFixed(1)}`).join("");
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = [d[0], ...d.slice(1).map((v, i) => (v * d[i] <= 0 ? 0 : (v + d[i]) / 2)), d[n - 2]];
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) m[i] = m[i + 1] = 0;
    else {
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const h = a * a + b * b;
      if (h > 9) {
        const k = 3 / Math.sqrt(h);
        m[i] = k * a * d[i];
        m[i + 1] = k * b * d[i];
      }
    }
  }
  let path = `M${xs[0].toFixed(1)},${ys[0].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1] - xs[i]) / 3;
    path += `C${(xs[i] + h).toFixed(1)},${(ys[i] + m[i] * h).toFixed(1)} ${(xs[i + 1] - h).toFixed(1)},${(ys[i + 1] - m[i + 1] * h).toFixed(1)} ${xs[i + 1].toFixed(1)},${ys[i + 1].toFixed(1)}`;
  }
  return path;
}

function chartSvg(r: Result, W: number): string {
  const H = CHART_H;
  const L = 36;
  const R = 8;
  const T = 10;
  const B = 24;
  const pts = r.series.length ? r.series : [{ s: 1, wpm: r.wpm, raw: r.raw, err: 0 }];
  const { max, step } = niceMax(Math.max(...pts.map((p) => Math.max(p.wpm, p.raw))) * 1.05);
  const n = pts.length;
  const x = (i: number) => (n === 1 ? L + (W - L - R) / 2 : L + (i / (n - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const base = H - B;

  let grid = "";
  for (let v = 0; v <= max + 1e-9; v += step) {
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 10}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
  }
  // x labels: about one every 70px, always the last one, in seconds
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - L) / 70))));
  pts.forEach((p, i) => {
    const last = i === n - 1;
    if (last || (i % every === 0 && n - 1 - i >= every / 2))
      grid += `<text x="${x(i)}" y="${H - 4}" text-anchor="${last && n > 1 ? "end" : i === 0 && n > 1 ? "start" : "middle"}">${p.s}${last ? "s" : ""}</text>`;
  });

  const xs = pts.map((_, i) => x(i));
  const wpmD = n > 1 ? smooth(xs, pts.map((p) => y(p.wpm))) : `M${L},${y(r.wpm)}L${W - R},${y(r.wpm)}`;
  const rawD = n > 1 ? smooth(xs, pts.map((p) => y(p.raw))) : "";
  const area = n > 1 ? `${wpmD}L${xs[n - 1]},${base}L${xs[0]},${base}Z` : "";

  // errors: small red bars standing on the baseline, height by count
  const maxErr = Math.max(1, ...pts.map((p) => p.err));
  const bw = Math.max(3, Math.min(10, ((W - L - R) / Math.max(n, 2)) * 0.35));
  const errs = pts
    .map((p, i) => (p.err > 0 ? `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${(base - 6 - (p.err / maxErr) * 22).toFixed(1)}" width="${bw.toFixed(1)}" height="${(6 + (p.err / maxErr) * 22).toFixed(1)}" rx="1.5"/>` : ""))
    .join("");

  return `<svg class="chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <defs><linearGradient id="chart-fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--accent)" stop-opacity="0.22"/>
      <stop offset="1" stop-color="var(--accent)" stop-opacity="0"/>
    </linearGradient></defs>
    <g class="grid">${grid}</g>
    <g class="errs">${errs}</g>
    <path class="area" d="${area}" fill="url(#chart-fade)"/>
    <path class="raw draw" d="${rawD}"/>
    <path class="wpm draw" d="${wpmD}"/>
    <g class="hover" hidden><line y1="${T}" y2="${base}"/><circle class="hw" r="4.5"/><circle class="hr" r="3"/></g>
  </svg>`;
}

/** Mounts the chart into `box`, redraws on resize, shows a tooltip on hover. */
function mountChart(box: HTMLElement, r: Result) {
  const pts = r.series;
  let W = 0;
  const draw = () => {
    const w = Math.round(box.clientWidth);
    if (!w || w === W) return;
    const first = W === 0;
    W = w;
    box.querySelector("svg")?.remove();
    box.insertAdjacentHTML("afterbegin", chartSvg(r, W));
    box.querySelectorAll<SVGPathElement>(".draw").forEach((p) => {
      p.style.setProperty("--len", String(Math.ceil(p.getTotalLength()) + 1));
      if (!first) p.classList.remove("draw"); // animate only once
    });
  };
  draw();
  const ro = new ResizeObserver(draw);
  ro.observe(box);
  // stop observing once the result is replaced
  const mo = new MutationObserver(() => {
    if (!box.isConnected) {
      ro.disconnect();
      mo.disconnect();
    }
  });
  mo.observe(document.body, { childList: true, subtree: true });

  if (pts.length < 2) return;
  const tip = box.querySelector(".chart-tip") as HTMLElement;
  box.addEventListener("pointermove", (e) => {
    const svg = box.querySelector("svg")!;
    const rect = svg.getBoundingClientRect();
    const L = 36;
    const R = 8;
    const i = Math.round(((e.clientX - rect.left - L) / (W - L - R)) * (pts.length - 1));
    if (i < 0 || i >= pts.length) return hide();
    const p = pts[i];
    const { max } = niceMax(Math.max(...pts.map((q) => Math.max(q.wpm, q.raw))) * 1.05);
    const px = L + (i / (pts.length - 1)) * (W - L - R);
    const py = (v: number) => 10 + (1 - v / max) * (CHART_H - 10 - 24);
    const g = svg.querySelector(".hover") as SVGGElement;
    g.removeAttribute("hidden");
    g.querySelector("line")!.setAttribute("x1", String(px));
    g.querySelector("line")!.setAttribute("x2", String(px));
    const hw = g.querySelector(".hw")!;
    hw.setAttribute("cx", String(px));
    hw.setAttribute("cy", String(py(p.wpm)));
    const hr = g.querySelector(".hr")!;
    hr.setAttribute("cx", String(px));
    hr.setAttribute("cy", String(py(p.raw)));
    tip.innerHTML = `<b>${p.s}s</b><span><i class="k-wpm"></i>wpm ${Math.round(p.wpm)}</span><span><i class="k-raw"></i>raw ${Math.round(p.raw)}</span>${p.err ? `<span class="e">${t("res.errors", { n: p.err })}</span>` : ""}`;
    tip.hidden = false;
    const left = Math.min(Math.max(px + 12, 0), W - tip.offsetWidth);
    tip.style.transform = `translate(${px + 12 + tip.offsetWidth > W ? px - 12 - tip.offsetWidth : left}px, 0)`;
  });
  const hide = () => {
    tip.hidden = true;
    box.querySelector(".hover")?.setAttribute("hidden", "");
  };
  box.addEventListener("pointerleave", hide);
}

/** Keys and pairs that cost the most in this run. */
function troubleKeys(keys: KeyStats): string {
  const missed = Object.entries(keys.chars)
    .filter(([, s]) => s[1] > 0)
    .sort((a, b) => b[1][1] - a[1][1] || errRate(b[1]) - errRate(a[1]))
    .slice(0, 6);
  const pairs = Object.entries(keys.bigrams)
    .filter(([b, s]) => s[1] > 0 && !b.includes("\n"))
    .sort((a, b) => b[1][1] - a[1][1])
    .slice(0, 4);
  if (!missed.length) return `<div class="trouble"><span class="label">${t("res.clean")}</span></div>`;
  const kbd = (k: string, n: number) => `<span class="tk"><kbd>${esc(k)}</kbd><small>×${n}</small></span>`;
  return `<div class="trouble">
    <span class="label">${t("res.missed")}</span>${missed.map(([c, s]) => kbd(keyLabel(c), s[1])).join("")}
    ${pairs.length ? `<span class="label">${t("res.pairs")}</span>${pairs.map(([b, s]) => kbd(bigramLabel(b), s[1])).join("")}` : ""}
  </div>`;
}

export function renderResult(el: HTMLElement, r: Result, sn: Snippet, prevBest: number, keys: KeyStats) {
  const pb = r.wpm > prevBest && prevBest > 0;
  el.innerHTML = `
    <div class="big">
      <div><div class="label">${t("res.wpm")}${pb ? `<span class="pb">${t("res.newBest")}</span>` : ""}</div><div class="value">${r.wpm}</div></div>
      <div><div class="label">${t("res.acc")}</div><div class="value">${Math.round(r.acc)}%</div></div>
    </div>
    <div class="chart-box"><div class="chart-tip" hidden></div></div>
    <div class="stats-row">
      <div class="stat"><div class="label">${t("res.snippet")}</div><div class="value"><small>${sn.drill ? t("drill.lang") : LANG_LABEL[sn.lang]} ·</small> ${esc(sn.drill ? t("drill.title", { kind: t(`drill.${sn.id.slice(6)}` as "drill.symbols") }) : sn.title)}${sn.part ? ` <small>› ${esc(sn.part)}</small>` : ""}</div></div>
      <div class="stat"><div class="label">${t("res.raw")}</div><div class="value">${r.raw}</div></div>
      <div class="stat"><div class="label">${t("res.consistency")}</div><div class="value">${r.consistency}%</div></div>
      <div class="stat"><div class="label">${t("res.time")}</div><div class="value">${fmtTime(r.timeMs)}</div></div>
      <div class="stat"><div class="label">${t("res.chars")}</div><div class="value">${r.correct}<small>/${r.errors}</small></div></div>
      <div class="stat"><div class="label">${t("res.best")}</div><div class="value">${Math.max(prevBest, r.wpm)}</div></div>
    </div>
    ${troubleKeys(keys)}
    <div class="actions">
      <button class="btn" data-act="replay"><kbd>r</kbd> ${t("act.replay")}</button>
      <button class="btn" data-act="repeat"><kbd>esc</kbd> ${t("act.repeat")}</button>
      <button class="btn" data-act="next"><kbd>enter</kbd> ${t("act.next")}</button>
      <button class="btn" data-act="pick"><kbd>ctrl</kbd>+<kbd>o</kbd> ${t("act.choose")}</button>
    </div>`;
  mountChart(el.querySelector(".chart-box") as HTMLElement, r);
}

/* ---------------- modal infrastructure ---------------- */

export interface Modal {
  key(e: KeyboardEvent): void;
  close(): void;
}

let open: Modal | null = null;
export const activeModal = () => open;
export const setModal = (m: Modal) => (open = m);

export function mount(html: string, onClose?: () => void, wide = false): { root: HTMLElement; modal: HTMLElement; close: () => void } {
  const root = document.getElementById("modal-root")!;
  const overlay = document.createElement("div");
  overlay.className = "overlay";
  overlay.innerHTML = `<div class="modal${wide ? " wide" : ""}">${html}</div>`;
  root.appendChild(overlay);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    open = null;
    onClose?.();
    // fade out, then drop it; the overlay no longer takes clicks meanwhile
    overlay.classList.add("closing");
    const done = () => overlay.remove();
    overlay.addEventListener("animationend", done, { once: true });
    setTimeout(done, 250); // reduced motion / no animation fallback
  };
  overlay.addEventListener("mousedown", (e) => {
    if (e.target === overlay) close();
  });
  return { root: overlay, modal: overlay.firstElementChild as HTMLElement, close };
}

/* ---------------- snippet picker ---------------- */

type PickItem = { kind: "random" } | { kind: "snippet"; s: Snippet };

export function openPicker(
  snippets: Snippet[],
  current: Snippet,
  lang: Lang,
  onPick: (s: Snippet | "random") => void,
) {
  const { modal, close } = mount(
    `<input class="modal-search" placeholder="${t("pick.search")}" spellcheck="false" />
     <div class="modal-body"></div>`,
  );
  const input = modal.querySelector("input")!;
  const body = modal.querySelector(".modal-body") as HTMLElement;
  const bests = bestMap();
  const order = [lang, ...LANGS.filter((l) => l !== lang)];
  let items: PickItem[] = [];
  let sel = 0;

  const render = () => {
    const q = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const match = (s: Snippet) => {
      const hay = `${displayTitle(s)} ${s.tags.join(" ")} ${s.lang} ${LANG_LABEL[s.lang]} ${t(`level.${s.level}`)}`.toLowerCase();
      return q.every((w) => hay.includes(w));
    };
    items = q.length ? [] : [{ kind: "random" }];
    let html = q.length
      ? ""
      : `<button class="pick" data-i="0"><span>⟳</span><span class="name">${t("pick.random", { lang: LANG_LABEL[lang], what: t(snippets.some((s) => s.part) ? "pick.fragment" : "pick.snippet") })}</span><span></span></button>`;
    for (const l of order) {
      const group = snippets.filter((s) => s.lang === l && match(s));
      if (!group.length) continue;
      html += `<div class="pick-group">${LANG_LABEL[l]}</div>`;
      for (const s of group) {
        const i = items.push({ kind: "snippet", s }) - 1;
        const best = bests.get(s.id) ?? 0;
        html += `<button class="pick" data-i="${i}">
          <span class="pick-level">${levelDots(s.level)}</span>
          <span><span class="name ${s.id === current.id ? "cur" : ""}">${esc(s.title)}${s.part ? ` <span class="part">› ${esc(s.part)}</span>` : ""}</span><span class="tags">${esc(s.tags.join(" · "))}</span></span>
          <span class="pbv">${best ? `${best} wpm` : ""}</span>
        </button>`;
      }
    }
    body.innerHTML = html || `<div class="empty">${t("pick.none")}</div>`;
    sel = Math.min(sel, Math.max(0, items.length - 1));
    highlight(false);
  };

  const highlight = (scroll = true) => {
    body.querySelectorAll(".pick").forEach((b, i) => b.classList.toggle("sel", i === sel));
    if (scroll) body.querySelector(".pick.sel")?.scrollIntoView({ block: "nearest" });
  };

  const choose = (i: number) => {
    const it = items[i];
    if (!it) return;
    close();
    onPick(it.kind === "random" ? "random" : it.s);
  };

  input.addEventListener("input", () => {
    sel = 0;
    render();
  });
  body.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".pick");
    if (b) choose(Number(b.dataset.i));
  });
  body.addEventListener("mousemove", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".pick");
    if (b && Number(b.dataset.i) !== sel) {
      sel = Number(b.dataset.i);
      highlight(false);
    }
  });

  render();
  // start on the current snippet
  const curIdx = items.findIndex((it) => it.kind === "snippet" && it.s.id === current.id);
  if (curIdx >= 0) sel = curIdx;
  highlight();
  input.focus();

  open = {
    close,
    key(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault();
        sel = (sel + 1) % Math.max(1, items.length);
        highlight();
      } else if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) {
        e.preventDefault();
        sel = (sel - 1 + items.length) % Math.max(1, items.length);
        highlight();
      } else if (e.key === "Enter") {
        e.preventDefault();
        choose(sel);
      }
    },
  };
}

/* ---------------- settings ---------------- */

type Opt<T> = [label: string, value: T];

// Takes a getter, not a snapshot: every change replaces the settings object,
// so a captured one would keep highlighting the old choice.
export function openSettings(get: () => Settings, onChange: (patch: Partial<Settings>) => void, onReset: () => void) {
  // rebuilt on every render so a language switch re-translates the modal live
  const rows = (): { key: keyof Settings; label: string; hint?: string; opts: Opt<unknown>[] }[] => {
    const onOff: Opt<boolean>[] = [[t("opt.off"), false], [t("opt.on"), true]];
    return [
      { key: "uiLang", label: t("set.uiLang"), opts: UI_LANGS.map((l) => [UI_LANG_LABEL[l], l]) },
      { key: "theme", label: t("set.themeDark"), opts: THEMES.filter((th) => !th.light).map((th) => [th.name, th.name]) },
      { key: "theme", label: t("set.themeLight"), opts: THEMES.filter((th) => th.light).map((th) => [th.name, th.name]) },
      { key: "font", label: t("set.font"), opts: FONTS.map((f) => [f.name, f.id]) },
      { key: "fontSize", label: t("set.fontSize"), opts: FONT_SIZES.map((v) => [String(v), v]) },
      { key: "lines", label: t("set.lines"), opts: LINE_COUNTS.map((v) => [String(v), v]) },
      { key: "syntax", label: t("set.syntax"), hint: t("set.syntaxHint"), opts: onOff },
      { key: "skipComments", label: t("set.skipComments"), hint: t("set.skipCommentsHint"), opts: onOff },
      { key: "strict", label: t("set.strict"), hint: t("set.strictHint"), opts: onOff },
      { key: "sqlCase", label: t("set.sqlCase"), hint: t("set.sqlCaseHint"), opts: [["UPPER", "upper"], ["lower", "lower"]] },
      { key: "caret", label: t("set.caret"), opts: (["line", "block", "underline"] as const).map((c) => [t(`opt.${c}`), c]) },
      { key: "smoothCaret", label: t("set.smoothCaret"), opts: CARET_GLIDES.map((g) => [t(`opt.${g}`), g]) },
      { key: "sound", label: t("set.sound"), opts: (["off", "click", "thock"] as const).map((c) => [t(`opt.${c}`), c]) },
      { key: "lineNumbers", label: t("set.lineNumbers"), opts: onOff },
      { key: "keyboard", label: t("set.keyboard"), hint: t("set.keyboardHint"), opts: onOff },
      { key: "kbLayout", label: t("set.kbLayout"), hint: t("set.kbLayoutHint"), opts: KB_LAYOUTS.map((l) => [KB_LAYOUT_LABEL[l], l]) },
      { key: "zen", label: t("set.zen"), hint: t("set.zenHint"), opts: onOff },
    ];
  };

  const swatch = (name: string) => {
    const th = THEMES.find((x) => x.name === name)!;
    return `<span class="swatch" style="--sw-bg:${th.bg}"><i style="background:${th.accent}"></i>${name}</span>`;
  };

  const { modal, close } = mount(`<div class="modal-head"></div><div class="modal-body"></div>`);
  const head = modal.querySelector(".modal-head") as HTMLElement;
  void loadAllFontCss(); // font buttons preview each font in its own face
  const body = modal.querySelector(".modal-body") as HTMLElement;

  let current = rows();
  const render = () => {
    current = rows();
    head.textContent = t("set.title");
    body.innerHTML =
      current
        .map(
          (r, ri) => `<div class="set-row">
        <div class="label">${r.label}${r.hint ? `<small>${r.hint}</small>` : ""}</div>
        <div class="seg">${r.opts
          .map(
            ([label, v], oi) =>
              `<button data-r="${ri}" data-o="${oi}" class="${get()[r.key] === v ? "on" : ""}">${
                r.key === "theme" ? swatch(label) : r.key === "font" ? `<span style="font-family:'${label}'">${label}</span>` : label
              }</button>`,
          )
          .join("")}</div>
      </div>`,
        )
        .join("") +
      `<div class="set-row"><div class="label">${t("set.history")}<small>${t("set.historyHint")}</small></div>
        <div class="seg"><button data-reset>${t("set.reset")}</button></div></div>`;
  };

  body.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.reset !== undefined) {
      if (b.dataset.armed) {
        onReset();
        b.textContent = t("set.cleared");
      } else {
        b.dataset.armed = "1";
        b.textContent = t("set.resetConfirm");
      }
      return;
    }
    const r = current[Number(b.dataset.r)];
    const v = r.opts[Number(b.dataset.o)][1];
    onChange({ [r.key]: v } as Partial<Settings>);
    if (r.key === "uiLang") return render(); // every label changes
    // same key can span rows (dark / light themes): refresh all of them
    body.querySelectorAll<HTMLButtonElement>("button[data-r]").forEach((x) => {
      const row = current[Number(x.dataset.r)];
      x.classList.toggle("on", get()[row.key] === row.opts[Number(x.dataset.o)][1]);
    });
  });

  render();
  open = {
    close,
    key(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    },
  };
}

/* ---------------- trainer symbols ---------------- */

const CHAR_GROUPS: [key: string, chars: string][] = [
  ["train.brackets", "()[]{}<>"],
  ["train.quotes", "'\"`"],
  ["train.math", "+-*/=%^"],
  ["train.punct", ",.;:!?"],
  ["train.special", "~@#$&_|\\"],
];

const LETTER_GROUPS: [key: string, chars: string][] = [
  ["train.vowels", "aeiou"],
  ["train.rare", "jqxzkv"],
  ["train.homeRow", "asdfghjkl"],
  ["train.left", "qwertasdfgzxcvb"],
  ["train.right", "yuiophjklnm"],
];

/**
 * Toggle a set of characters; typing one toggles it too.
 *   symbols: which symbols the trainers use ("" = all of them)
 *   letters: which letters the words trainer leans on ("" = no priority)
 */
export function openCharPicker(get: () => string, onChange: (chars: string) => void, kind: "symbols" | "letters" = "symbols") {
  const letters = kind === "letters";
  const universe = letters ? LETTERS : ALL_SYMBOLS;
  const groups = letters ? LETTER_GROUPS : CHAR_GROUPS;
  const { modal, close } = mount(`<div class="modal-head"></div><div class="modal-body chars-body"></div>`);
  const head = modal.querySelector(".modal-head") as HTMLElement;
  const body = modal.querySelector(".modal-body") as HTMLElement;
  // symbols: "" means all, so every symbol shows as on; letters: "" means none
  const chosen = () => new Set(get() || (letters ? "" : ALL_SYMBOLS));
  const set = (next: Set<string>) => {
    const s = [...universe].filter((c) => next.has(c)).join("");
    // symbols: all or nothing = all (a trainer needs something to train)
    onChange(letters ? s : s.length === universe.length || !s.length ? "" : s);
    render();
  };
  const render = () => {
    const on = chosen();
    head.textContent = t(letters ? "train.focusTitle" : "train.charsTitle");
    body.innerHTML = `
      <div class="char-grid${letters ? " letters" : ""}">${[...universe]
        .map((c) => `<button class="char${on.has(c) ? " on" : ""}" data-c="${esc(c)}">${esc(c)}</button>`)
        .join("")}</div>
      <div class="seg char-groups">
        ${letters ? `<button data-none>${t("train.none")}</button>` : `<button data-all>${t("train.all")}</button>`}
        ${groups.map(([k, cs]) => `<button data-only="${esc(cs)}">${t(k as "train.all")} <small>${esc(cs)}</small></button>`).join("")}
      </div>
      <small class="chars-hint">${t(letters ? "train.focusHint" : "train.charsHint")}</small>`;
  };
  body.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.c !== undefined) {
      const on = chosen();
      // symbols, from "all": a click means train only this one
      if (!letters && !get()) set(new Set([b.dataset.c]));
      else {
        if (on.has(b.dataset.c)) on.delete(b.dataset.c);
        else on.add(b.dataset.c);
        set(on);
      }
    } else if (b.dataset.all !== undefined) set(new Set(ALL_SYMBOLS));
    else if (b.dataset.none !== undefined) set(new Set());
    else if (b.dataset.only !== undefined) set(new Set(b.dataset.only));
  });
  render();
  open = {
    close,
    key(e) {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        close();
      } else if (e.key.length === 1 && universe.includes(e.key.toLowerCase()) && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        [...body.querySelectorAll<HTMLButtonElement>(".char")].find((x) => x.dataset.c === (letters ? e.key.toLowerCase() : e.key))?.click();
      }
    },
  };
}

/* ---------------- command palette ---------------- */

export interface Command {
  label: string;
  hint?: string;
  active?: boolean;
  swatch?: string;
  run: () => void;
}

export function openPalette(cmds: Command[]) {
  const { modal, close } = mount(
    `<input class="modal-search" placeholder="${t("pal.search")}" spellcheck="false" />
     <div class="modal-body palette"></div>`,
  );
  const input = modal.querySelector("input")!;
  const body = modal.querySelector(".modal-body") as HTMLElement;
  let shown: Command[] = [];
  let sel = 0;

  const render = () => {
    const q = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    shown = cmds.filter((c) => q.every((w) => `${c.label} ${c.hint ?? ""}`.toLowerCase().includes(w)));
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    body.innerHTML = shown.length
      ? shown
          .map(
            (c, i) => `<button class="pick cmd${i === sel ? " sel" : ""}" data-i="${i}">
              <span class="dot ${c.active ? "on" : ""}">${c.swatch ? `<i style="background:${c.swatch}"></i>` : c.active ? "●" : ""}</span>
              <span class="name">${esc(c.label)}</span>
              <span class="hint">${esc(c.hint ?? "")}</span>
            </button>`,
          )
          .join("")
      : `<div class="empty">${t("pal.none")}</div>`;
  };
  const highlight = () => {
    body.querySelectorAll(".pick").forEach((b, i) => b.classList.toggle("sel", i === sel));
    body.querySelector(".pick.sel")?.scrollIntoView({ block: "nearest" });
  };
  const run = (i: number) => {
    const c = shown[i];
    if (!c) return;
    close();
    c.run();
  };

  input.addEventListener("input", () => {
    sel = 0;
    render();
  });
  body.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".pick");
    if (b) run(Number(b.dataset.i));
  });
  body.addEventListener("mousemove", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".pick");
    if (b && Number(b.dataset.i) !== sel) {
      sel = Number(b.dataset.i);
      highlight();
    }
  });
  render();
  input.focus();

  open = {
    close,
    key(e) {
      if (e.key === "Escape" || ((e.ctrlKey || e.metaKey) && e.code === "KeyK")) {
        e.preventDefault();
        close();
      } else if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault();
        sel = (sel + 1) % Math.max(1, shown.length);
        highlight();
      } else if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) {
        e.preventDefault();
        sel = (sel - 1 + shown.length) % Math.max(1, shown.length);
        highlight();
      } else if (e.key === "Enter") {
        e.preventDefault();
        run(sel);
      }
    },
  };
}
