import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSkipMask, type Keystroke } from "./engine";
import { fragmentsOf } from "./fragments";
import { tokenize } from "./highlight";
import { makeScorer, runKeyStats, textWeakness, weakestChars } from "./keystats";
import { parseSnippet, type Snippet } from "./snippets";

const ks = (list: [string, boolean, number][]): Keystroke[] => list.map(([exp, ok, t]) => ({ exp, ok, t }));

describe("key stats", () => {
  it("counts misses and timing per char and bigram", () => {
    const run = runKeyStats(
      ks([
        ["a", true, 0],
        ["b", false, 100],
        ["b", true, 300],
        ["c", true, 400],
      ]),
    );
    expect(run.chars.b).toEqual([2, 1, 200, 1]);
    // the first stroke has no previous key, so no latency
    expect(run.chars.a).toEqual([1, 0, 0, 0]);
    // "bb" is skipped because the previous b was a miss
    expect(run.bigrams).toEqual({ ab: [1, 1, 0, 0], bc: [1, 0, 100, 1] });
  });

  it("ignores pauses for speed", () => {
    const run = runKeyStats(ks([["a", true, 0], ["b", true, 5000]]));
    expect(run.chars.b[3]).toBe(0);
  });

  it("scores weak keys above 1 and finds them", () => {
    const strokes: Keystroke[] = [];
    let t = 0;
    for (let i = 0; i < 400; i++) {
      const exp = "abcd{"[i % 5];
      const miss = exp === "{" && i % 2 === 0;
      t += exp === "{" ? 600 : 150;
      strokes.push({ exp, ok: !miss, t });
    }
    const stats = runKeyStats(strokes);
    const sc = makeScorer(stats);
    expect(sc.char("{")).toBeGreaterThan(1.5);
    expect(sc.char("a")).toBeLessThan(1);
    expect(weakestChars(stats, sc)[0]).toBe("{");

    const weakText = "{{{ {{{";
    const easyText = "abcd abcd";
    const w = (s: string) => textWeakness(s, new Uint8Array(s.length), sc);
    expect(w(weakText)).toBeGreaterThan(w(easyText));
  });
});

const load = (lang: string, file: string): Snippet =>
  parseSnippet(`../snippets/${lang}/${file}`, readFileSync(`snippets/${lang}/${file}`, "utf8"));

describe("fragments", () => {
  it("splits every snippet into non-empty, short-ish pieces that cover real code", () => {
    for (const lang of ["go", "python", "sql"]) {
      for (const f of readdirSync(`snippets/${lang}`)) {
        const s = load(lang, f);
        const frags = fragmentsOf(s);
        expect(frags.length).toBeGreaterThan(0);
        for (const fr of frags) {
          expect(fr.code.trim().length).toBeGreaterThan(0);
          const skip = buildSkipMask(fr.code, tokenize(fr.code, fr.lang), true);
          expect(skip.some((v) => v === 0)).toBe(true);
          if (frags.length > 1) expect(fr.id).toMatch(/@\d+$/);
        }
      }
    }
  });

  it("names go functions and methods", () => {
    const parts = fragmentsOf(load("go", "11-hashmap.go")).map((f) => f.part);
    expect(parts).toContain("HashMap.Set");
    expect(parts).toContain("HashMap.resize");
  });

  it("keeps plpgsql bodies and transactions in one piece", () => {
    const sql = fragmentsOf(load("sql", "19-plpgsql-triggers.sql"));
    const audit = sql.find((f) => f.code.includes("FUNCTION audit()"))!;
    expect(audit.code).toContain("END;\n$$;");
    const tx = fragmentsOf(load("sql", "09-transactions.sql"));
    const first = tx[0].code;
    expect(first.startsWith("BEGIN;")).toBe(true);
    expect(first.trimEnd().endsWith("COMMIT;")).toBe(true);
  });

  it("splits long python classes into methods, dedented", () => {
    const frags = fragmentsOf(load("python", "07-hashmap.py"));
    const set = frags.find((f) => f.part === "HashMap.__setitem__")!;
    expect(set.code.startsWith("def __setitem__")).toBe(true);
  });
});

import { Engine, BACKSPACE } from "./engine";
import { makeDrill } from "./drills";

describe("corrections and replay log", () => {
  const mk = (t: string) => new Engine(t, tokenize(t, "go"), { skipComments: true, strict: false });

  it("inserts wrong chars, blocks until they are deleted, marks fixes", () => {
    const e = mk("ab");
    e.input("x", 1);
    e.input("a", 2); // correct char, but a wrong one is pending: also extra
    expect(e.extras).toEqual(["x", "a"]);
    expect(e.pos).toBe(0);
    e.backspace(false, 2);
    e.backspace(false, 2);
    expect(e.extras).toEqual([]);
    e.input("a", 3);
    expect(e.isFixed(0)).toBe(true);
    e.input("b", 4);
    expect(e.isFixed(1)).toBe(true); // the 2nd wrong key stood over "b"
  });

  it("logs every input for replay, and replaying it reproduces the run", () => {
    const e = mk("if x {\n    y\n}");
    let t = 10;
    for (const k of ["i", "g", BACKSPACE, "f", " ", "x", " ", "{", "\n", "y", "\n", "}"]) {
      if (k === BACKSPACE) e.backspace(false, (t += 50));
      else e.input(k, (t += 50));
    }
    expect(e.done).toBe(true);
    const r = mk("if x {\n    y\n}");
    for (const ev of e.events) {
      if (ev.k === BACKSPACE) r.backspace(false, 1000 + ev.t);
      else r.input(ev.k, 1000 + ev.t);
    }
    expect(r.done).toBe(true);
    expect(Array.from(r.state)).toEqual(Array.from(e.state));
    expect(r.endAt - r.startAt).toBe(e.endAt - e.startAt);
  });
});

describe("drills", () => {
  it("generates typeable lines with no skipped chars", () => {
    for (const kind of ["symbols", "digits", "mixed"] as const) {
      const d = makeDrill(kind);
      const lines = d.code.split("\n");
      expect(lines.length).toBe(8);
      const skip = buildSkipMask(d.code, tokenize(d.code, d.lang), true);
      // every char is typed: drills must not contain anything the caret skips
      expect(Array.from(skip).every((v) => v === 0)).toBe(true);
      if (kind === "digits") expect(/\d/.test(d.code)).toBe(true);
    }
  });
});

import { ALL_SYMBOLS, keySequence, wrapped } from "./drills";

describe("trainers", () => {
  const noSkip = (code: string) =>
    Array.from(buildSkipMask(code, tokenize(code, "go"), true)).every((v) => v === 0);

  it("keys: only the chosen symbols, the group size, each at least twice, no triples", () => {
    for (const group of [2, 3, 4]) {
      for (let r = 0; r < 50; r++) {
        const seq = keySequence("()[]{}<>", group, null);
        const used = new Set(seq);
        expect(used.size).toBe(group);
        for (const c of used) {
          expect("()[]{}<>").toContain(c);
          expect(seq.split(c).length - 1).toBeGreaterThanOrEqual(2);
        }
        expect(/(.)\1\1/.test(seq)).toBe(false);
      }
    }
  });

  it("keys: is a strict tile drill", () => {
    const d = makeDrill("keys", { chars: "`~", group: 2 });
    expect(d.tiles && d.strict).toBe(true);
    expect(d.code.startsWith("`~`~") || d.code.startsWith("~`~`")).toBe(true);
  });

  it("wrap: every chosen symbol appears, nothing is skipped", () => {
    for (let r = 0; r < 30; r++) {
      const code = wrapped(ALL_SYMBOLS, 5, 46, null);
      for (const c of ALL_SYMBOLS) expect(code, `missing ${c}`).toContain(c);
      expect(noSkip(code)).toBe(true);
      for (const line of code.split("\n")) expect(line).toMatch(/^\S/);
    }
    const only = wrapped("~-_=+", 3, 40, null);
    expect(only.replace(/[a-zA-Z0-9 \n]/g, "")).toMatch(/^[~\-_=+]+$/);
  });

  it("sentences: plain sentences, one per line, nothing skipped", () => {
    const d = makeDrill("sentences");
    expect(d.code.split("\n").length).toBe(5);
    expect(noSkip(d.code)).toBe(true);
  });

  it("sentences: all ASCII, unique, nothing the caret would skip", () => {
    expect(SENTENCES.length).toBeGreaterThanOrEqual(490);
    expect(new Set(SENTENCES).size).toBe(SENTENCES.length);
    for (const x of SENTENCES) {
      expect(x, x).toMatch(/^[ -~]+$/);
      expect(noSkip(x), x).toBe(true);
    }
  });
});

import { SENTENCES } from "./sentences";
import { loadWordList, nextWord, WORD_LISTS } from "./wordlist";

describe("word lists", () => {
  it("has 15k unique lowercase words, most frequent first", async () => {
    const all = await loadWordList();
    expect(all.length).toBe(15000);
    expect(new Set(all).size).toBe(15000);
    expect(all.every((w) => /^[a-z]+$/.test(w))).toBe(true);
    expect(all.slice(0, 5)).toEqual(["the", "to", "and", "of", "a"]);
  });

  it("words: draws from the chosen list without early repeats", async () => {
    const all = await loadWordList();
    for (const size of WORD_LISTS) {
      const allowed = new Set(all.slice(0, size));
      const seen = new Set<string>();
      for (let i = 0; i < 500; i++) {
        const w = nextWord(size);
        expect(allowed.has(w), `${w} in ${size}`).toBe(true);
        expect(seen.has(w), `${w} repeated`).toBe(false);
        seen.add(w);
      }
    }
  });

  it("words: every priority letter gets its share, even rare ones in the 1k list", async () => {
    await loadWordList();
    const counts: Record<string, number> = { q: 0, w: 0, z: 0, x: 0 };
    const n = 3000;
    for (let i = 0; i < n; i++) {
      const word = nextWord(1000, "qwzx");
      for (const c of "qzx") if (word.includes(c)) counts[c]++;
      if (word.includes("w")) counts.w++;
    }
    // ~65% focus words split four ways: ~16% each; w also appears in normal words.
    // rare letters draw from a varied pool, not the 3-10 words the 1k list has
    const zs = new Set(Array.from({ length: 400 }, () => nextWord(1000, "z")).filter((w) => w.includes("z")));
    expect(zs.size).toBeGreaterThanOrEqual(50);
    for (const c of "qzx") expect(counts[c] / n, c).toBeGreaterThan(0.1);
    expect(counts.w / n).toBeLessThan(0.4);
  });

  it("words: priority letters come up in about half the words or more", async () => {
    await loadWordList();
    const d = makeDrill("words", { list: 5000, focus: "q" });
    const ws = d.code.split(/\s+/);
    expect(d.code.split("\n").length).toBe(6);
    expect(ws.filter((w) => w.includes("q")).length / ws.length).toBeGreaterThan(0.3);
    expect(d.tags).not.toContain("fallback");
    expect(Array.from(buildSkipMask(d.code, tokenize(d.code, "go"), true)).every((v) => v === 0)).toBe(true);
  });

  it("wrap: uses the chosen word list", async () => {
    const all = await loadWordList();
    const allowed = new Set(all.slice(0, 1000));
    const d = makeDrill("wrap", { list: 1000, chars: "[]" });
    const plain = d.code.toLowerCase().match(/[a-z]+/g)!;
    expect(plain.every((w) => allowed.has(w) || w === "s")).toBe(true);
  });
});

import { recaseSql } from "./sqlcase";

describe("sql keyword case", () => {
  it("lowercases keywords/types only, never strings or identifiers", () => {
    const src = "SELECT Name, 'PAID' AS s FROM \"Orders\" WHERE x IS NOT NULL AND t::TIMESTAMPTZ > now()";
    expect(recaseSql(src, "lower")).toBe(
      "select Name, 'PAID' as s from \"Orders\" where x is not null and t::timestamptz > now()",
    );
  });

  it("round-trips every sql snippet: only letter case changes, strings stay exact", () => {
    for (const f of readdirSync("snippets/sql")) {
      const code = load("sql", f).code;
      const lower = recaseSql(code, "lower");
      expect(lower.toLowerCase()).toBe(code.toLowerCase());
      const strings = (s: string) => s.match(/'(?:[^']|'')*'/g) ?? [];
      expect(strings(lower)).toEqual(strings(code));
      expect(recaseSql(lower, "upper")).toBe(recaseSql(code, "upper"));
    }
  });
});
