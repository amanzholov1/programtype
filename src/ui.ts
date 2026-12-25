import { bigramLabel, errRate, keyLabel, type KeyStats } from "./keystats";
import { displayTitle, LANG_LABEL, LANGS, LEVEL_LABEL, type Lang, type Snippet } from "./snippets";
import type { Result } from "./stats";
import { THEMES } from "./themes";
import { bestFor, loadResults, type Settings } from "./storage";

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
  if (!missed.length) return `<div class="trouble"><span class="label">clean run: no missed keys</span></div>`;
  const kbd = (t: string, n: number) => `<span class="tk"><kbd>${esc(t)}</kbd><small>×${n}</small></span>`;
  return `<div class="trouble">
    <span class="label">missed</span>${missed.map(([c, s]) => kbd(keyLabel(c), s[1])).join("")}
    ${pairs.length ? `<span class="label">pairs</span>${pairs.map(([b, s]) => kbd(bigramLabel(b), s[1])).join("")}` : ""}
  </div>`;
}

export function renderResult(el: HTMLElement, r: Result, sn: Snippet, prevBest: number, keys: KeyStats) {
  const pb = r.wpm > prevBest && prevBest > 0;
  el.innerHTML = `
    <div class="big">
      <div><div class="label">wpm${pb ? `<span class="pb">new best</span>` : ""}</div><div class="value">${r.wpm}</div></div>
      <div><div class="label">acc</div><div class="value">${Math.round(r.acc)}%</div></div>
    </div>
    ${chart(r)}
    <div class="stats-row">
      <div class="stat"><div class="label">snippet</div><div class="value"><small>${LANG_LABEL[sn.lang]} ·</small> ${esc(sn.title)}${sn.part ? ` <small>› ${esc(sn.part)}</small>` : ""}</div></div>
      <div class="stat"><div class="label">raw</div><div class="value">${r.raw}</div></div>
      <div class="stat"><div class="label">consistency</div><div class="value">${r.consistency}%</div></div>
      <div class="stat"><div class="label">time</div><div class="value">${fmtTime(r.timeMs)}</div></div>
      <div class="stat"><div class="label">chars</div><div class="value">${r.correct}<small>/${r.errors}</small></div></div>
      <div class="stat"><div class="label">best</div><div class="value">${Math.max(prevBest, r.wpm)}</div></div>
    </div>
    ${troubleKeys(keys)}
    <div class="actions">
      <button class="btn" data-act="repeat"><kbd>tab</kbd> repeat</button>
      <button class="btn" data-act="next"><kbd>enter</kbd> next snippet</button>
      <button class="btn" data-act="pick"><kbd>esc</kbd> choose</button>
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
    `<input class="modal-search" placeholder="search snippets: title, tag, level…" spellcheck="false" />
     <div class="modal-body"></div>`,
  );
  const input = modal.querySelector("input")!;
  const body = modal.querySelector(".modal-body") as HTMLElement;
  const results = loadResults();
  const order = [lang, ...LANGS.filter((l) => l !== lang)];
  let items: PickItem[] = [];
  let sel = 0;

  const render = () => {
    const q = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const match = (s: Snippet) => {
      const hay = `${displayTitle(s)} ${s.tags.join(" ")} ${s.lang} ${LANG_LABEL[s.lang]} ${LEVEL_LABEL[s.level]}`.toLowerCase();
      return q.every((w) => hay.includes(w));
    };
    items = q.length ? [] : [{ kind: "random" }];
    let html = q.length
      ? ""
      : `<button class="pick" data-i="0"><span>⟳</span><span class="name">random ${LANG_LABEL[lang]} ${snippets.some((s) => s.part) ? "fragment" : "snippet"}</span><span></span></button>`;
    for (const l of order) {
      const group = snippets.filter((s) => s.lang === l && match(s));
      if (!group.length) continue;
      html += `<div class="pick-group">${LANG_LABEL[l]}</div>`;
      for (const s of group) {
        const i = items.push({ kind: "snippet", s }) - 1;
        const best = bestFor(s.id, results);
        html += `<button class="pick" data-i="${i}">
          <span class="pick-level">${levelDots(s.level)}</span>
          <span><span class="name ${s.id === current.id ? "cur" : ""}">${esc(s.title)}${s.part ? ` <span class="part">› ${esc(s.part)}</span>` : ""}</span><span class="tags">${esc(s.tags.join(" · "))}</span></span>
          <span class="pbv">${best ? `${best} wpm` : ""}</span>
        </button>`;
      }
    }
    body.innerHTML = html || `<div class="empty">nothing found</div>`;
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

export function openSettings(s: Settings, onChange: (patch: Partial<Settings>) => void, onReset: () => void) {
  const onOff: Opt<boolean>[] = [["off", false], ["on", true]];
  const rows: { key: keyof Settings; label: string; hint?: string; opts: Opt<unknown>[] }[] = [
    { key: "theme", label: "theme", opts: THEMES.map((t) => [t.name, t.name]) },
    { key: "syntax", label: "syntax colors", hint: "dim syntax colors for untyped code", opts: onOff },
    { key: "skipComments", label: "skip comments", hint: "caret jumps over comments", opts: onOff },
    { key: "strict", label: "strict mode", hint: "wrong key does not move the caret", opts: onOff },
    { key: "caret", label: "caret", opts: [["line", "line"], ["block", "block"], ["underline", "underline"]] },
    { key: "smoothCaret", label: "smooth caret", opts: onOff },
    { key: "sound", label: "key sound", opts: [["off", "off"], ["click", "click"], ["thock", "thock"]] },
    { key: "fontSize", label: "font size", opts: [16, 18, 20, 22, 24].map((v) => [String(v), v]) },
    { key: "lines", label: "visible lines", opts: [8, 10, 12, 16, 20].map((v) => [String(v), v]) },
    { key: "lineNumbers", label: "line numbers", opts: onOff },
  ];

  const swatch = (name: string) => {
    const t = THEMES.find((x) => x.name === name)!;
    return `<span class="swatch" style="--sw-bg:${t.bg}"><i style="background:${t.accent}"></i>${name}</span>`;
  };

  const { modal, close } = mount(`<div class="modal-head">settings</div><div class="modal-body"></div>`);
  const body = modal.querySelector(".modal-body") as HTMLElement;

  const render = () => {
    body.innerHTML =
      rows
        .map(
          (r, ri) => `<div class="set-row">
        <div class="label">${r.label}${r.hint ? `<small>${r.hint}</small>` : ""}</div>
        <div class="seg">${r.opts
          .map(
            ([label, v], oi) =>
              `<button data-r="${ri}" data-o="${oi}" class="${s[r.key] === v ? "on" : ""}">${
                r.key === "theme" ? swatch(label) : label
              }</button>`,
          )
          .join("")}</div>
      </div>`,
        )
        .join("") +
      `<div class="set-row"><div class="label">history<small>clears all saved results</small></div>
        <div class="seg"><button data-reset>reset stats</button></div></div>`;
  };

  body.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.reset !== undefined) {
      if (b.dataset.armed) {
        onReset();
        b.textContent = "cleared";
      } else {
        b.dataset.armed = "1";
        b.textContent = "click again to confirm";
      }
      return;
    }
    const r = rows[Number(b.dataset.r)];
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
