import { bigramLabel, errRate, keyLabel, type KeyStats } from "./keystats";
import { displayTitle, LANG_LABEL, LANGS, type Lang, type Snippet } from "./snippets";
import type { Result } from "./stats";
import { FONT_SIZES, FONTS, LINE_COUNTS, loadAllFontCss } from "./fonts";
import { t, UI_LANG_LABEL, UI_LANGS } from "./i18n";
import { THEMES } from "./themes";
import { bestMap, type Settings } from "./storage";

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export const levelDots = (l: number) =>
  [1, 2, 3].map((i) => `<i class="${i <= l ? "on" : ""}"></i>`).join("");

export const fmtTime = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
};

/* ---------------- result ---------------- */

function chart(r: Result): string {
  const W = 640;
  const H = 190;
  const L = 34;
  const B = 22;
  const T = 8;
  const pts = r.series;
  const maxY = Math.max(10, Math.ceil((Math.max(...pts.map((p) => Math.max(p.wpm, p.raw))) * 1.1) / 10) * 10);
  const n = Math.max(2, pts.length);
  const x = (s: number) => L + ((s - 1) / (n - 1)) * (W - L - 4);
  const y = (v: number) => T + (1 - v / maxY) * (H - T - B);

  const line = (key: "wpm" | "raw") =>
    pts.map((p, i) => `${i ? "L" : "M"}${x(p.s).toFixed(1)},${y(p[key]).toFixed(1)}`).join("");
  const wpmPath = pts.length > 1 ? line("wpm") : `M${L},${y(r.wpm)}L${W - 4},${y(r.wpm)}`;
  const rawPath = pts.length > 1 ? line("raw") : "";
  const area = pts.length > 1 ? `${wpmPath}L${x(pts[pts.length - 1].s)},${H - B}L${L},${H - B}Z` : "";

  let grid = "";
  for (let i = 0; i <= 4; i++) {
    const v = (maxY / 4) * i;
    grid += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
  }
  const step = Math.max(1, Math.ceil(pts.length / 8));
  for (const p of pts) {
    if ((p.s - 1) % step === 0 || p.s === pts.length) {
      grid += `<text x="${x(p.s)}" y="${H - 4}" text-anchor="middle">${p.s}</text>`;
    }
  }
  const errs = pts
    .filter((p) => p.err > 0)
    .map((p) => {
      const cx = x(p.s);
      const cy = y(p.raw);
      const d = 3.5;
      return `<path d="M${cx - d},${cy - d}L${cx + d},${cy + d}M${cx + d},${cy - d}L${cx - d},${cy + d}"/>`;
    })
    .join("");

  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <g class="grid">${grid}</g>
    <path class="area" d="${area}"/>
    <path class="raw draw" d="${rawPath}"/>
    <path class="wpm draw" d="${wpmPath}"/>
    <g class="errs">${errs}</g>
  </svg>`;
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
    ${chart(r)}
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
      <button class="btn" data-act="repeat"><kbd>tab</kbd> ${t("act.repeat")}</button>
      <button class="btn" data-act="next"><kbd>enter</kbd> ${t("act.next")}</button>
      <button class="btn" data-act="pick"><kbd>esc</kbd> ${t("act.choose")}</button>
    </div>`;
  el.querySelectorAll<SVGPathElement>(".chart .draw").forEach((p) => {
    const len = p.getTotalLength();
    p.style.setProperty("--len", String(Math.ceil(len) + 1));
  });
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
  const close = () => {
    overlay.remove();
    open = null;
    onClose?.();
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
      { key: "theme", label: t("set.theme"), opts: THEMES.map((th) => [th.name, th.name]) },
      { key: "font", label: t("set.font"), opts: FONTS.map((f) => [f.name, f.id]) },
      { key: "fontSize", label: t("set.fontSize"), opts: FONT_SIZES.map((v) => [String(v), v]) },
      { key: "lines", label: t("set.lines"), opts: LINE_COUNTS.map((v) => [String(v), v]) },
      { key: "syntax", label: t("set.syntax"), hint: t("set.syntaxHint"), opts: onOff },
      { key: "skipComments", label: t("set.skipComments"), hint: t("set.skipCommentsHint"), opts: onOff },
      { key: "strict", label: t("set.strict"), hint: t("set.strictHint"), opts: onOff },
      { key: "sqlCase", label: t("set.sqlCase"), hint: t("set.sqlCaseHint"), opts: [["UPPER", "upper"], ["lower", "lower"]] },
      { key: "caret", label: t("set.caret"), opts: (["line", "block", "underline"] as const).map((c) => [t(`opt.${c}`), c]) },
      { key: "smoothCaret", label: t("set.smoothCaret"), opts: onOff },
      { key: "sound", label: t("set.sound"), opts: (["off", "click", "thock"] as const).map((c) => [t(`opt.${c}`), c]) },
      { key: "lineNumbers", label: t("set.lineNumbers"), opts: onOff },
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
    render();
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
