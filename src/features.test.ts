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
