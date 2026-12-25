import { tokenize, Tok } from "./highlight";
import type { Snippet } from "./snippets";

export type SqlCase = "upper" | "lower";

const CASED = new Set<number>([Tok.Keyword, Tok.Type, Tok.Const]);

/**
 * Re-cases SQL keywords, types and constants. Strings, identifiers and
 * comments are untouched, so the statement stays valid either way
 * (Postgres keywords are case-insensitive).
 */
export function recaseSql(code: string, mode: SqlCase): string {
  const toks = tokenize(code, "sql");
  let out = "";
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    out += CASED.has(toks[i]) ? (mode === "lower" ? c.toLowerCase() : c.toUpperCase()) : c;
  }
  return out;
}

/**
 * The text the user actually types for a snippet under current settings.
 * "upper" means as written in the file (keywords upper, types like `text`
 * lower by convention); only "lower" rewrites anything.
 */
export function codeFor(s: Snippet, sqlCase: SqlCase): string {
  return s.lang === "sql" && !s.drill && sqlCase === "lower" ? recaseSql(s.code, "lower") : s.code;
}
