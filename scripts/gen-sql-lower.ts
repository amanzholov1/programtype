// Writes every SQL snippet with lower-case keywords (the "lower" setting)
// into the given directory, so check-snippets.sh can run them in Postgres.
// usage: tsx scripts/gen-sql-lower.ts <out-dir>
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseSnippet } from "../src/snippets";
import { recaseSql } from "../src/sqlcase";

const out = process.argv[2];
if (!out) throw new Error("usage: gen-sql-lower.ts <out-dir>");
mkdirSync(out, { recursive: true });
const dir = "snippets/sql";
for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql"))) {
  const s = parseSnippet(`../${dir}/${f}`, readFileSync(join(dir, f), "utf8"));
  writeFileSync(join(out, f), recaseSql(s.code, "lower") + "\n");
}
