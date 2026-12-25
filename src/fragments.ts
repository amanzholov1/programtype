import { normalizeCode, type Snippet } from "./snippets";

// Splits a full snippet into short drills: one Go/Python top-level
// declaration or one SQL statement each. Tiny pieces are merged with
// their neighbour so every fragment is worth typing.

interface Range {
  start: number; // line index, inclusive
  end: number; // inclusive
  names: string[];
}

const MIN_LINES = 3; // non-blank lines

function goRanges(lines: string[]): Range[] {
  const out: Range[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const m = /^(func|type|var|const)\b/.exec(l);
    if (!m) continue;
    let start = i;
    while (start > 0 && lines[start - 1].startsWith("//")) start--;
    let end = i;
    if (/[{(]$/.test(l)) {
      end = i + 1;
      while (end < lines.length && lines[end] !== "}" && lines[end] !== ")") end++;
    }
    out.push({ start, end: Math.min(end, lines.length - 1), names: [goName(l)] });
    i = end;
  }
  return out;
}

function goName(l: string): string {
  let m = /^func\s+\(\s*\w*\s*\*?(\w+)[^)]*\)\s*(\w+)/.exec(l);
  if (m) return `${m[1]}.${m[2]}`;
  m = /^func\s+(\w+)/.exec(l);
  if (m) return m[1];
  m = /^type\s+(\w+)/.exec(l);
  if (m) return m[1];
  return /^const/.test(l) ? "consts" : "vars";
}

// Python: top-level def/class blocks; classes longer than this are split
// into their methods so one drill stays short.
const MAX_CLASS_LINES = 30;

function pyRanges(lines: string[], lo = 0, hi = lines.length - 1, ind = "", cls = ""): Range[] {
  const out: Range[] = [];
  const starter = new RegExp(`^${ind}(@|def |async def |class |if __name__)`);
  const indentOf = (x: string) => x.length - x.trimStart().length;
  // a line at or above our indent ends the block, unless it closes a
  // bracket of a multi-line signature: ") -> None:"
  const ends = (x: string) => x.trim() !== "" && indentOf(x) <= ind.length && !/^\s*[)\]}]/.test(x);
  for (let i = lo; i <= hi; i++) {
    if (!starter.test(lines[i])) continue;
    const start = i;
    let j = i;
    while (j <= hi && lines[j].startsWith(`${ind}@`)) j++; // decorators
    let end = j;
    for (let k = j + 1; k <= hi; k++) {
      if (ends(lines[k])) break;
      if (lines[k].trim() !== "") end = k;
    }
    const head = (lines[j] ?? "").trim();
    const m = /^(?:async\s+)?(def|class)\s+(\w+)/.exec(head);
    const name = m ? (cls ? `${cls}.${m[2]}` : m[2]) : "main";

    if (m?.[1] === "class" && !ind && end - start + 1 > MAX_CLASS_LINES) {
      const methods = pyRanges(lines, j + 1, end, "    ", m[2]);
      if (methods.length > 1) {
        methods[0] = { ...methods[0], start }; // class header rides with the first method
        // keep ranges contiguous so lines between methods aren't lost
        for (let k = 0; k < methods.length; k++) {
          methods[k].end = k + 1 < methods.length ? methods[k + 1].start - 1 : end;
        }
        out.push(...methods);
        i = end;
        continue;
      }
    }
    out.push({ start, end, names: [name] });
    i = end;
  }
  return out;
}

function sqlRanges(lines: string[]): Range[] {
  const out: Range[] = [];
  let start = -1;
  let inDollar = false;
  let inTx = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (start < 0) {
      if (l.trim() === "" || l.trim().startsWith("--")) continue;
      start = i;
    }
    for (const _ of l.matchAll(/\$[A-Za-z_]*\$/g)) inDollar = !inDollar;
    if (inDollar || !/;\s*$/.test(l)) continue;

    // statement finished on this line
    const first = lines[start].trim();
    if (/^BEGIN\b/i.test(first) && !inTx && !/^(COMMIT|ROLLBACK)\b/i.test(first)) inTx = true;
    if (inTx) {
      // keep a whole transaction together: BEGIN ... COMMIT
      if (/^\s*(COMMIT|END|ROLLBACK)\s*;/i.test(l)) inTx = false;
      else continue;
    }
    out.push({ start, end: i, names: [sqlName(lines, start, i)] });
    start = -1;
  }
  if (start >= 0) out.push({ start, end: lines.length - 1, names: [sqlName(lines, start, lines.length - 1)] });
  return out;
}

// "SELECT id" says nothing: add the table it reads from / writes to
function sqlName(lines: string[], start: number, end: number): string {
  let t = lines[start].trim().replace(/[\s(,;]+$/, "");
  if (t.length < 18) {
    const body = lines.slice(start + 1, end + 1).join(" ");
    const m = /\b(FROM|INTO|UPDATE|ON)\s+([\w.]+)/i.exec(body);
    if (m) t += ` … ${m[1]} ${m[2]}`;
  }
  return t.length > 32 ? `${t.slice(0, 31)}…` : t;
}

const fmtNames = (names: string[]) => {
  const u = [...new Set(names)];
  const joined = u.join(" + ");
  return joined.length <= 40 ? joined : `${u[0]} +${u.length - 1}`;
};

function mergeTiny(ranges: Range[], lines: string[]): Range[] {
  const size = (r: Range) => lines.slice(r.start, r.end + 1).filter((l) => l.trim()).length;
  const join = (a: Range, b: Range): Range => ({ start: a.start, end: b.end, names: [...a.names, ...b.names] });
  const out: Range[] = [];
  let acc: Range | null = null;
  for (const r of ranges) {
    acc = acc ? join(acc, r) : r;
    if (size(acc) >= MIN_LINES) {
      out.push(acc);
      acc = null;
    }
  }
  if (acc) {
    const last = out.pop();
    out.push(last ? join(last, acc) : acc);
  }
  return out;
}

function dedent(code: string): string {
  const lines = code.split("\n");
  const ind = Math.min(...lines.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length));
  return ind > 0 && Number.isFinite(ind) ? lines.map((l) => l.slice(ind)).join("\n") : code;
}

const cache = new Map<string, Snippet[]>();

export function fragmentsOf(s: Snippet): Snippet[] {
  const hit = cache.get(s.id);
  if (hit) return hit;
  const lines = s.code.split("\n");
  const raw = s.lang === "go" ? goRanges(lines) : s.lang === "python" ? pyRanges(lines) : sqlRanges(lines);
  const ranges = mergeTiny(raw, lines);
  const frags =
    ranges.length < 2
      ? [s]
      : ranges.map((r, k) => ({
          ...s,
          id: `${s.id}@${k + 1}`,
          parent: s.id,
          part: fmtNames(r.names),
          code: dedent(normalizeCode(lines.slice(r.start, r.end + 1).join("\n"))),
        }));
  cache.set(s.id, frags);
  return frags;
}
