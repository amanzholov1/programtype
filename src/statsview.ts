import { avgMs, bigramLabel, errRate, keyLabel, loadKeyStats, makeScorer, type KeyStats, type Stat } from "./keystats";
import { LANG_LABEL, LANGS, type Lang, type Snippet } from "./snippets";
import { loadResults, loadSettings, type SavedResult } from "./storage";
import { buildLayout, keyMap, type PhysKey } from "./keyboard";
import { t as tr } from "./i18n";
import { esc, fmtTime, mount, setModal } from "./ui";

type Tab = "overview" | "progress" | "keys";
let lastTab: Tab = "overview";
let keyMode: "errors" | "speed" = "errors";

const LANG_COLOR: Record<Lang, string> = { go: "var(--kw)", python: "var(--num)", sql: "var(--fn)" };

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/* ---------------- generic svg line chart ---------------- */

interface Series {
  color: string;
  pts: [number, number][];
  line?: boolean;
  dots?: boolean;
  width?: number;
  label?: string;
}

function lineChart(series: Series[], xMin: number, xMax: number, xLabel: (x: number) => string | null): string {
  const W = 820;
  const H = 210;
  const L = 36;
  const B = 24;
  const T = 10;
  const ys = series.flatMap((s) => s.pts.map((p) => p[1]));
  const maxY = Math.max(10, Math.ceil((Math.max(...ys, 0) * 1.1) / 10) * 10);
  const span = Math.max(1, xMax - xMin);
  const x = (v: number) => L + ((v - xMin) / span) * (W - L - 8);
  const y = (v: number) => T + (1 - v / maxY) * (H - T - B);

  let g = "";
  for (let i = 0; i <= 4; i++) {
    const v = (maxY / 4) * i;
    g += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
  }
  const step = Math.max(1, Math.ceil(span / 8));
  for (let v = xMin; v <= xMax; v += step) {
    const lbl = xLabel(v);
    if (lbl) g += `<text x="${x(v)}" y="${H - 5}" text-anchor="middle">${lbl}</text>`;
  }

  let body = "";
  for (const s of series) {
    if (s.line && s.pts.length > 1) {
      const d = s.pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
      body += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width ?? 2}" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    if (s.dots || (s.line && s.pts.length === 1)) {
      body += s.pts
        .map(
          (p) =>
            `<circle cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="${s.dots ? 3 : 4}" fill="${s.color}" opacity="${s.dots ? 0.55 : 1}"/>`,
        )
        .join("");
    }
  }
  return `<svg class="chart pchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><g class="grid">${g}</g>${body}</svg>`;
}

const legend = (items: [string, string][]) =>
  `<div class="legend">${items.map(([c, l]) => `<span><i style="background:${c}"></i>${l}</span>`).join("")}</div>`;

/* ---------------- tabs ---------------- */

function overview(all: SavedResult[], title: (r: SavedResult) => string): string {
  const last10 = all.slice(-10);
  const first10 = all.slice(0, 10);
  const time = all.reduce((a, r) => a + r.timeMs, 0);
  const delta = all.length >= 20 ? Math.round(avg(last10.map((r) => r.wpm)) - avg(first10.map((r) => r.wpm))) : null;
  const cards: [string, string][] = [
    [tr("st.tests"), String(all.length)],
    [tr("st.time"), fmtTime(time)],
    [tr("st.avgWpm"), String(Math.round(avg(last10.map((r) => r.wpm))))],
    [tr("st.avgAcc"), `${Math.round(avg(last10.map((r) => r.acc)))}%`],
    ...LANGS.map((l): [string, string] => {
      const rs = all.filter((r) => r.lang === l);
      return [tr("st.bestAvg", { lang: LANG_LABEL[l] }), rs.length ? `${Math.max(...rs.map((r) => r.wpm))} / ${Math.round(avg(rs.map((r) => r.wpm)))}` : "–"];
    }),
    [tr("st.since"), delta === null ? "–" : `${delta >= 0 ? "+" : ""}${delta} wpm`],
  ];
  const ago = (when: number) => {
    const m = Math.round((Date.now() - when) / 60000);
    if (m < 1) return tr("st.justNow");
    if (m < 60) return tr("st.mAgo", { n: m });
    const h = Math.round(m / 60);
    return h < 24 ? tr("st.hAgo", { n: h }) : tr("st.dAgo", { n: Math.round(h / 24) });
  };
  const recent = all.slice(-15).reverse();
  return `<div class="stat-grid">${cards
    .map(([l, v]) => `<div class="stat-card"><div class="label">${l}</div><div class="value">${v}</div></div>`)
    .join("")}</div>
    ${
      recent.length
        ? `<table class="hist"><tr><th>${tr("st.snippet")}</th><th>${tr("st.wpm")}</th><th>${tr("st.acc")}</th><th>${tr("st.timeCol")}</th><th></th></tr>${recent
            .map(
              (r) =>
                `<tr><td>${esc(title(r))}</td><td class="num">${r.wpm}</td><td>${Math.round(r.acc)}%</td><td>${fmtTime(r.timeMs)}</td><td>${ago(r.date)}</td></tr>`,
            )
            .join("")}</table>`
        : `<div class="empty">${tr("st.empty")}</div>`
    }`;
}

function progress(all: SavedResult[]): string {
  if (all.length < 2) return `<div class="empty">${tr("st.needMore")}</div>`;

  // 1. every test + moving average
  const tail = all.slice(-150);
  const offset = all.length - tail.length;
  const MA = 10;
  const ma: [number, number][] = tail.map((_, i) => {
    const win = tail.slice(Math.max(0, i - MA + 1), i + 1);
    return [offset + i + 1, Math.round(avg(win.map((r) => r.wpm)))];
  });
  const byLang = LANGS.map(
    (l): Series => ({
      color: LANG_COLOR[l],
      dots: true,
      pts: tail.flatMap((r, i): [number, number][] => (r.lang === l ? [[offset + i + 1, r.wpm]] : [])),
    }),
  );
  const perTest = lineChart(
    [...byLang, { color: "var(--accent)", line: true, width: 2.5, pts: ma }],
    offset + 1,
    all.length,
    (v) => String(Math.round(v)),
  );

  // 2. daily average per language
  const days = [...new Set(all.map((r) => dayKey(r.date)))].sort().slice(-30);
  const daily = LANGS.map((l): Series => {
    const pts: [number, number][] = [];
    days.forEach((d, i) => {
      const rs = all.filter((r) => r.lang === l && dayKey(r.date) === d);
      if (rs.length) pts.push([i, Math.round(avg(rs.map((r) => r.wpm)))]);
    });
    return { color: LANG_COLOR[l], line: true, pts };
  });
  const perDay = lineChart(daily, 0, Math.max(1, days.length - 1), (v) => {
    const d = days[Math.round(v)];
    return d ? d.slice(5) : null;
  });
  const dailyAcc = days.map((d) => {
    const rs = all.filter((r) => dayKey(r.date) === d);
    return `<td>${d.slice(5)}</td><td class="num">${Math.round(avg(rs.map((r) => r.wpm)))}</td><td>${Math.round(avg(rs.map((r) => r.acc)))}%</td><td>${rs.length}</td>`;
  });

  const langLegend = LANGS.map((l): [string, string] => [LANG_COLOR[l], LANG_LABEL[l]]);
  return `<div class="section-title">${tr("st.perTest")}</div>
    ${legend([...langLegend, ["var(--accent)", tr("st.avgOf", { n: MA })]])}
    ${perTest}
    <div class="section-title">${tr("st.daily")}</div>
    ${legend(langLegend)}
    ${perDay}
    ${days.length < 2 ? `<div class="empty small">${tr("st.tomorrow")}</div>` : ""}
    <table class="hist"><tr><th>${tr("st.day")}</th><th>${tr("st.wpm")}</th><th>${tr("st.acc")}</th><th>${tr("st.testsCol")}</th></tr>${dailyAcc
      .reverse()
      .slice(0, 7)
      .map((r) => `<tr>${r}</tr>`)
      .join("")}</table>`;
}


function sumStats(ks: KeyStats, chars: string[]): Stat {
  const t: Stat = [0, 0, 0, 0];
  for (const c of chars) {
    const s = ks.chars[c];
    if (s) for (let i = 0; i < 4; i++) t[i] += s[i];
  }
  return t;
}

function keys(ks: KeyStats): string {
  const sc = makeScorer(ks);
  if (sc.strokes < 50) return `<div class="empty">${tr("st.keysEmpty")}</div>`;

  const MIN = 5;
  // the heatmap is the keyboard the user picked (ANSI / ISO, PC / Mac): every
  // char's stats land on the physical key that types it (`, ~ on Mac ISO sit
  // next to left shift; an ISO board's extra \ key gets nothing)
  const phys = buildLayout(loadSettings().kbLayout);
  const map = keyMap(phys);
  const charsOf = new Map<PhysKey, string[]>();
  for (const [c, tgt] of map) if (c !== "\b") charsOf.set(tgt.key, [...(charsOf.get(tgt.key) ?? []), c]);

  const cells = phys.map((k) => {
    const pos = `left:calc(var(--u) * ${k.x});top:calc(var(--u) * ${k.y});width:calc(var(--u) * ${k.w} - var(--gap));height:calc(var(--u) * ${k.h ?? 1} - var(--gap))`;
    const chars = charsOf.get(k) ?? [];
    const iso = k.iso ? " iso-enter" : "";
    // modifiers and function keys: drawn for orientation, no stats
    if (!chars.length) {
      const label = k.code === "Space" ? tr("kb.space") : k.label ?? k.base ?? "";
      return `<div class="key fn${iso}" style="${pos}"><span class="kl">${esc(label)}</span></div>`;
    }
    const s = sumStats(ks, chars);
    const enough = s[0] >= MIN;
    let pct = 0;
    let val = "";
    if (enough && keyMode === "errors") {
      const r = errRate(s);
      // relative to your average: average keys stay neutral
      pct = Math.min(1, Math.max(0, (r - sc.globalErr) / (sc.globalErr * 3))) * 75;
      val = `${Math.round(r * 100)}%`;
    } else if (enough) {
      const ratio = avgMs(s) / sc.globalMs;
      pct = Math.min(1, Math.max(0, (ratio - 0.85) / 0.9)) * 75;
      val = `${Math.round(avgMs(s))}`;
    }
    const color = keyMode === "errors" ? "var(--err)" : "var(--num)";
    const wide = k.code === "Space" || k.code === "Enter";
    const label = k.code === "Space" ? tr("kb.space") : k.code === "Enter" ? tr("kb.enter") : esc(k.base!);
    const tip = tr("st.tip", { keys: chars.map(keyLabel).join(" "), n: s[0], miss: Math.round(errRate(s) * 100), ms: Math.round(avgMs(s)) });
    const shift = k.shift && !/[A-Z]/.test(k.shift) ? `<span class="sh">${esc(k.shift)}</span>` : "";
    return `<div class="key${wide ? " wide" : ""}${iso} ${enough ? "" : "few"}" title="${esc(tip)}" style="${pos};background:color-mix(in srgb, ${color} ${pct.toFixed(0)}%, var(--keybg))">
        ${shift}<span class="kl">${label}</span><span class="kv">${val}</span>
      </div>`;
  });
  const rows = `<div class="kb-board">${cells.join("")}</div>`;

  const list = (title: string, entries: [string, Stat][], fmt: (s: Stat) => string, lbl = keyLabel) =>
    `<div class="klist"><div class="section-title">${title}</div>${
      entries.length
        ? entries.map(([k, s]) => `<div class="krow"><kbd>${esc(lbl(k))}</kbd><span>${fmt(s)}</span><small>${s[0]}×</small></div>`).join("")
        : `<div class="empty small">${tr("st.notEnough")}</div>`
    }</div>`;
  const top = (m: Record<string, Stat>, min: number, by: (s: Stat) => number, skipNl = false) =>
    Object.entries(m)
      .filter(([k, s]) => s[0] >= min && by(s) > 0 && !(skipNl && k.includes("\n")))
      .sort((a, b) => by(b[1]) - by(a[1]))
      .slice(0, 8);

  return `<div class="kb-head">
      <div class="seg"><button data-km="errors" class="${keyMode === "errors" ? "on" : ""}">${tr("st.misses")}</button><button data-km="speed" class="${keyMode === "speed" ? "on" : ""}">${tr("st.speed")}</button></div>
      <span class="hint">${tr(keyMode === "errors" ? "st.missesHint" : "st.speedHint")} · ${tr("st.hover")}</span>
    </div>
    <div class="kb phys">${rows}</div>
    <div class="klists">
      ${list(tr("st.mostMissed"), top(ks.chars, 10, errRate), (s) => `${(errRate(s) * 100).toFixed(1)}%`)}
      ${list(tr("st.slowest"), top(ks.chars, 10, avgMs), (s) => `${Math.round(avgMs(s))} ms`)}
      ${list(tr("st.mostMissedPairs"), top(ks.bigrams, 15, errRate, true), (s) => `${(errRate(s) * 100).toFixed(1)}%`, bigramLabel)}
      ${list(tr("st.slowestPairs"), top(ks.bigrams, 15, avgMs, true), (s) => `${Math.round(avgMs(s))} ms`, bigramLabel)}
    </div>`;
}

/* ---------------- modal ---------------- */

export function openStats(snippets: Snippet[]) {
  const all = loadResults();
  const ks = loadKeyStats();
  const title = (r: SavedResult) => r.title ?? snippets.find((s) => s.id === r.snippet)?.title ?? r.snippet;

  const { modal, close } = mount(
    `<div class="modal-head tabs">
      <button data-tab="overview">${tr("st.overview")}</button>
      <button data-tab="progress">${tr("st.progress")}</button>
      <button data-tab="keys">${tr("st.keys")}</button>
    </div><div class="modal-body"></div>`,
    undefined,
    true,
  );
  const body = modal.querySelector(".modal-body") as HTMLElement;
  const tabs: Tab[] = ["overview", "progress", "keys"];

  const show = (t: Tab) => {
    lastTab = t;
    modal.querySelectorAll<HTMLElement>("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    body.innerHTML = t === "overview" ? overview(all, title) : t === "progress" ? progress(all) : keys(ks);
    body.classList.remove("tab-in");
    void body.offsetWidth; // restart the fade (only on tab clicks, never while typing)
    body.classList.add("tab-in");
  };

  modal.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (b?.dataset.tab) show(b.dataset.tab as Tab);
    else if (b?.dataset.km) {
      keyMode = b.dataset.km as typeof keyMode;
      show("keys");
    }
  });
  show(lastTab);

  setModal({
    close,
    key(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "Tab" || e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const dir = e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey) ? -1 : 1;
        show(tabs[(tabs.indexOf(lastTab) + dir + tabs.length) % tabs.length]);
      }
    },
  });
}
