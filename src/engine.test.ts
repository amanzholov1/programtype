import { describe, expect, it } from "vitest";
import { Engine, St } from "./engine";
import { tokenize, Tok } from "./highlight";
import { normalizeCode, parseSnippet } from "./snippets";

const make = (text: string, lang: "go" | "python" | "sql" = "go", opts = {}) =>
  new Engine(text, tokenize(text, lang), { skipComments: true, strict: false, ...opts });

const typeAll = (e: Engine, s: string) => {
  let t = 1;
  for (const ch of s) e.input(ch, t++);
};

describe("engine", () => {
  it("auto-skips indentation after enter", () => {
    const e = make("if x {\n    y()\n}");
    typeAll(e, "if x {\ny()\n}");
    expect(e.done).toBe(true);
    expect(e.strokes.every((s) => s.ok)).toBe(true);
  });

  it("skips comment lines and the whitespace around comments", () => {
    const e = make("// head\n\na := 1 // note\n// mid\nb := 2");
    expect(e.typeable).toBe("a := 1\nb := 2".length);
    typeAll(e, "a := 1\nb := 2");
    expect(e.done).toBe(true);
  });

  it("requires an Enter for every blank line", () => {
    const e = make("a\n\n\n    b");
    typeAll(e, "a\n");
    expect(e.pos).toBe(2); // sitting on the first blank line
    e.input("b", 10); // typing ahead is an error, caret stays
    expect(e.pos).toBe(2);
    typeAll(e, "\n\nb");
    expect(e.done).toBe(true);
  });

  it("blank line next to a skipped comment line still needs Enter", () => {
    const e = make("a\n// c\n\nb");
    typeAll(e, "a\n\nb");
    expect(e.done).toBe(true);
  });

  it("types comments when skipping is off", () => {
    const e = make("x // c", "go", { skipComments: false });
    expect(e.typeable).toBe(6);
  });

  it("marks wrong chars and advances; backspace resets", () => {
    const e = make("abc");
    e.input("x", 1);
    expect(e.state[0]).toBe(St.Err);
    expect(e.pos).toBe(1);
    e.backspace(false);
    expect(e.state[0]).toBe(St.Pending);
    expect(e.pos).toBe(0);
  });

  it("never leaves a line early and never skips enter", () => {
    const e = make("ab\ncd");
    typeAll(e, "ab");
    e.input("c", 3); // expected newline
    expect(e.pos).toBe(2);
    e.input("\n", 4);
    expect(e.pos).toBe(3);
    e.input("\n", 5); // enter mid-line
    expect(e.pos).toBe(3);
  });

  it("strict mode blocks on errors", () => {
    const e = make("ab", "go", { strict: true });
    e.input("x", 1);
    expect(e.pos).toBe(0);
    expect(e.strokes[0].ok).toBe(false);
  });

  it("backspace crosses lines and skipped indentation", () => {
    const e = make("a\n    b");
    typeAll(e, "a\n");
    expect(e.pos).toBe(6);
    e.backspace(false);
    expect(e.pos).toBe(1);
    expect(e.text[e.pos]).toBe("\n");
  });

  it("ctrl+backspace deletes a word", () => {
    const e = make("foo bar.baz");
    typeAll(e, "foo bar");
    e.backspace(true);
    expect(e.pos).toBe(4);
    typeAll(e, "bar.baz");
    expect(e.done).toBe(true);
  });

  it("tracks correct count", () => {
    const e = make("abcd");
    typeAll(e, "abxd");
    expect(e.correct).toBe(3);
  });
});

describe("highlight", () => {
  it("tokenizes go", () => {
    const src = 'func main() { s := "hi" // c\n}';
    const t = tokenize(src, "go");
    expect(t[0]).toBe(Tok.Keyword);
    expect(t[5]).toBe(Tok.Func);
    expect(t[src.indexOf('"')]).toBe(Tok.Str);
    expect(t[src.indexOf("//")]).toBe(Tok.Comment);
  });

  it("tokenizes sql case-insensitively with dollar quotes", () => {
    const src = "select count(*) from t where x = 'a''b' -- c\n$$ BEGIN $$";
    const t = tokenize(src, "sql");
    expect(t[0]).toBe(Tok.Keyword);
    expect(t[src.indexOf("count")]).toBe(Tok.Func);
    expect(t[src.indexOf("'a")]).toBe(Tok.Str);
    expect(t[src.indexOf("b'") + 1]).toBe(Tok.Str);
    expect(t[src.indexOf("--")]).toBe(Tok.Comment);
    expect(t[src.indexOf("BEGIN")]).toBe(Tok.Keyword);
  });

  it("tokenizes python f-strings and decorators", () => {
    const src = '@wraps\ndef f(): return f"x{1}"';
    const t = tokenize(src, "python");
    expect(t[1]).toBe(Tok.Func);
    expect(t[src.indexOf('f"')]).toBe(Tok.Str);
  });
});

describe("snippets", () => {
  it("parses metadata and strips it", () => {
    const s = parseSnippet(
      "../snippets/go/06-worker-pool.go",
      "// @title: Worker pool\n// @level: 2\n// @tags: a, b\n\npackage main\n",
    );
    expect(s).toMatchObject({ id: "go/worker-pool", title: "Worker pool", level: 2, tags: ["a", "b"] });
    expect(s.code).toBe("package main");
  });

  it("normalizes tabs and trailing space", () => {
    expect(normalizeCode("\n\ta  \n\tb\n\n")).toBe("    a\n    b");
  });
});
