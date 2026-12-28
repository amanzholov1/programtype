export type Lang = "go" | "python" | "sql";
export type Level = 1 | 2 | 3;

export interface Snippet {
  id: string; // "go/worker-pool"
  lang: Lang;
  title: string;
  level: Level;
  tags: string[];
  code: string;
  /** Set on fragments: id of the file snippet and the fragment's name. */
  parent?: string;
  part?: string;
  /** Generated symbol/digit drill, not a real program. */
  drill?: boolean;
  /** keys trainer: big tiles instead of code lines */
  tiles?: boolean;
  /** always strict (wrong keys never inserted), whatever the setting */
  strict?: boolean;
  /** prose / symbols: no syntax colors, no comment skipping */
  plain?: boolean;
}

export const displayTitle = (s: Snippet) => (s.part ? `${s.title} › ${s.part}` : s.title);

export const LANGS: Lang[] = ["go", "python", "sql"];
export const LANG_LABEL: Record<Lang, string> = { go: "go", python: "python", sql: "postgres" };

const EXT: Record<string, Lang> = { go: "go", py: "python", sql: "sql" };

// Metadata lives in the leading comment block of each snippet file:
//   // @title: Worker pool        (go)
//   #  @level: 2                  (python)
//   -- @tags: dml, upsert         (sql)
// These lines (and blank lines right after them) are stripped before typing.
const META = /^\s*(?:\/\/|#|--)\s*@(\w+):\s*(.*)$/;

export function normalizeCode(src: string): string {
  const lines = src
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""));
  while (lines.length && lines[0] === "") lines.shift();
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines.join("\n");
}

export function parseSnippet(path: string, raw: string): Snippet {
  const file = path.split("/").pop()!;
  const dot = file.lastIndexOf(".");
  const name = file.slice(0, dot);
  const lang = EXT[file.slice(dot + 1)];
  if (!lang) throw new Error(`unknown snippet extension: ${path}`);

  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const meta: Record<string, string> = {};
  let i = 0;
  for (; i < lines.length; i++) {
    const m = META.exec(lines[i]);
    if (!m) break;
    meta[m[1].toLowerCase()] = m[2].trim();
  }

  const level = Number(meta.level);
  return {
    id: `${lang}/${name.replace(/^\d+[-_]/, "")}`,
    lang,
    title: meta.title || name.replace(/^\d+[-_]/, "").replace(/[-_]/g, " "),
    level: (level === 1 || level === 2 || level === 3 ? level : 1) as Level,
    tags: (meta.tags || "").split(",").map((t) => t.trim()).filter(Boolean),
    code: normalizeCode(lines.slice(i).join("\n")),
  };
}

let cache: Snippet[] | null = null;

export function allSnippets(): Snippet[] {
  if (cache) return cache;
  const files = import.meta.glob("../snippets/**/*.{go,py,sql}", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  // File names may carry an ordering prefix ("03-joins.sql"), so sort by path.
  cache = Object.keys(files)
    .sort()
    .map((p) => parseSnippet(p, files[p]))
    .sort((a, b) => LANGS.indexOf(a.lang) - LANGS.indexOf(b.lang) || a.level - b.level);
  return cache;
}
