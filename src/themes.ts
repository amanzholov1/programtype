export interface Theme {
  name: string;
  light?: boolean;
  bg: string;
  panel: string;
  text: string;
  dim: string; // untyped text when syntax is off
  sub: string; // secondary UI text
  accent: string; // caret, highlights
  err: string;
  fix: string; // chars corrected after a mistake
  syntax: {
    kw: string;
    type: string;
    fn: string;
    str: string;
    num: string;
    com: string;
    op: string;
    cst: string;
  };
}

export const THEMES: Theme[] = [
  {
    name: "ink",
    bg: "#101216",
    panel: "#181b21",
    text: "#dfe2e8",
    dim: "#4a505c",
    sub: "#6b7280",
    accent: "#7ee2b8",
    err: "#ff6b7d",
    fix: "#ffe14d",
    syntax: {
      kw: "#ff9e7a",
      type: "#7fd1c7",
      fn: "#8fb8ff",
      str: "#b9dc8c",
      num: "#f2c66d",
      com: "#5f6673",
      op: "#c6a8ff",
      cst: "#e6a5ff",
    },
  },
  {
    name: "dusk",
    bg: "#1a1625",
    panel: "#231e31",
    text: "#ece6f7",
    dim: "#544a6b",
    sub: "#7d7296",
    accent: "#ff8fb1",
    err: "#ff5c7a",
    fix: "#ffe066",
    syntax: {
      kw: "#ff8fb1",
      type: "#9ad7ff",
      fn: "#c4a7ff",
      str: "#ffd59a",
      num: "#ffb38a",
      com: "#5e5476",
      op: "#a7f3d0",
      cst: "#ff9d9d",
    },
  },
  {
    name: "matcha",
    bg: "#161a15",
    panel: "#1e231c",
    text: "#e3ead8",
    dim: "#4b5545",
    sub: "#75806c",
    accent: "#c3e07a",
    err: "#ff7b6b",
    fix: "#ffe45c",
    syntax: {
      kw: "#c3e07a",
      type: "#8ed6b5",
      fn: "#e6d18a",
      str: "#a8c98b",
      num: "#f0a868",
      com: "#56604f",
      op: "#b8c4a8",
      cst: "#e0a0c8",
    },
  },
  {
    name: "frost",
    bg: "#1c212a",
    panel: "#232934",
    text: "#e5e9f0",
    dim: "#4c566a",
    sub: "#7b8598",
    accent: "#88c0d0",
    err: "#e57b85",
    fix: "#ffe17a",
    syntax: {
      kw: "#81a1c1",
      type: "#8fbcbb",
      fn: "#88c0d0",
      str: "#a3be8c",
      num: "#d08770",
      com: "#58627a",
      op: "#b48ead",
      cst: "#ebcb8b",
    },
  },
  {
    name: "ember",
    bg: "#16110f",
    panel: "#201815",
    text: "#f1e4dc",
    dim: "#5a4a42",
    sub: "#8a766b",
    accent: "#ff8a4c",
    err: "#ff4d5e",
    fix: "#ffd23f",
    syntax: {
      kw: "#ff8a4c",
      type: "#f5c26b",
      fn: "#ffb38a",
      str: "#d4c38a",
      num: "#ff6f91",
      com: "#625048",
      op: "#e8a87c",
      cst: "#ff6f91",
    },
  },
  {
    // JetBrains IDEs, New UI "Dark" theme with its default code highlighting
    name: "jetbrains dark",
    bg: "#1e1f22",
    panel: "#2b2d30",
    text: "#bcbec4",
    dim: "#5a5d63",
    sub: "#7a7e85",
    // brighter than the keyword orange (#cf8e6d) so the caret never blends in
    accent: "#f28c4b",
    err: "#f75464",
    fix: "#e0bb65",
    syntax: {
      kw: "#cf8e6d",
      type: "#bcbec4",
      fn: "#56a8f5",
      str: "#6aab73",
      num: "#2aacb8",
      com: "#7a7e85",
      op: "#bcbec4",
      cst: "#c77dbb",
    },
  },
  {
    name: "midnight",
    bg: "#0f1420",
    panel: "#171e2e",
    text: "#d6deeb",
    dim: "#3d4760",
    sub: "#6c7a96",
    accent: "#7aa2f7",
    err: "#f7768e",
    fix: "#e0c36a",
    syntax: {
      kw: "#bb9af7",
      type: "#7dcfff",
      fn: "#7aa2f7",
      str: "#9ece6a",
      num: "#ff9e64",
      com: "#4d5875",
      op: "#89ddff",
      cst: "#f7a8c4",
    },
  },
  {
    name: "cocoa",
    bg: "#1d1918",
    panel: "#27211f",
    text: "#e8dcd3",
    dim: "#574b46",
    sub: "#8a7c74",
    accent: "#e8b07a",
    err: "#f2707a",
    fix: "#f0c96a",
    syntax: {
      kw: "#e59a8c",
      type: "#c9b27c",
      fn: "#9cc4b2",
      str: "#b8c98a",
      num: "#e8b07a",
      com: "#6b5d56",
      op: "#d3a6c5",
      cst: "#d3a6c5",
    },
  },
  {
    name: "paper",
    light: true,
    bg: "#f3efe7",
    panel: "#e9e3d8",
    text: "#2a2724",
    dim: "#b7ae9f",
    sub: "#8c8273",
    accent: "#d9480f",
    err: "#d6283c",
    fix: "#b7791f",
    syntax: {
      kw: "#b3361a",
      type: "#1f7a6b",
      fn: "#2457a6",
      str: "#5b7d1e",
      num: "#a8650a",
      com: "#a59c8e",
      op: "#7a4bb0",
      cst: "#a8326e",
    },
  },
  {
    // JetBrains IDEs, "Light" theme with its default code highlighting
    name: "jetbrains light",
    light: true,
    bg: "#ffffff",
    panel: "#f2f3f5",
    text: "#080808",
    dim: "#b4b8bf",
    sub: "#818594",
    accent: "#e66a17",
    err: "#e5383b",
    fix: "#f2c55c",
    syntax: {
      kw: "#0033b3",
      type: "#080808",
      fn: "#00627a",
      str: "#067d17",
      num: "#1750eb",
      com: "#8c8c8c",
      op: "#080808",
      cst: "#871094",
    },
  },
  {
    name: "snow",
    light: true,
    bg: "#f4f6f9",
    panel: "#e7ebf1",
    text: "#1f2733",
    dim: "#b2bac7",
    sub: "#7a8496",
    accent: "#2f6fde",
    err: "#d92d4a",
    fix: "#f0c040",
    syntax: {
      kw: "#8a3fd1",
      type: "#0f7b8a",
      fn: "#2f6fde",
      str: "#3d8a2e",
      num: "#c25e00",
      com: "#9aa3b2",
      op: "#5b6578",
      cst: "#c2347a",
    },
  },
  {
    name: "mint",
    light: true,
    bg: "#f1f6f2",
    panel: "#e2ebe4",
    text: "#1e2a23",
    dim: "#aebdb2",
    sub: "#73857a",
    accent: "#10956a",
    err: "#d6404e",
    fix: "#e8b923",
    syntax: {
      kw: "#b5472b",
      type: "#0d7d6c",
      fn: "#2b62a8",
      str: "#4b8a1f",
      num: "#b06a00",
      com: "#9aac9f",
      op: "#6a5aa8",
      cst: "#a83a78",
    },
  },
];

export const DARK_DEFAULT = "jetbrains dark";
export const LIGHT_DEFAULT = "jetbrains light";

export const themeOf = (name: string) => THEMES.find((x) => x.name === name) ?? THEMES[0];

export function applyTheme(name: string) {
  const t = themeOf(name);
  document.documentElement.classList.toggle("light", !!t.light);
  document.documentElement.style.colorScheme = t.light ? "light" : "dark";
  const r = document.documentElement.style;
  r.setProperty("--bg", t.bg);
  r.setProperty("--panel", t.panel);
  r.setProperty("--text", t.text);
  r.setProperty("--dim", t.dim);
  r.setProperty("--sub", t.sub);
  r.setProperty("--accent", t.accent);
  r.setProperty("--err", t.err);
  r.setProperty("--fix", t.fix);
  for (const [k, v] of Object.entries(t.syntax)) r.setProperty(`--${k}`, v);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t.bg);
}
