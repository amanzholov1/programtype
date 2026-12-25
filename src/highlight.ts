import type { Lang } from "./snippets";

// Token kinds, one per character. Kept numeric so the renderer can map
// them to CSS classes t0..t8 without allocating strings per char.
export const enum Tok {
  Plain = 0,
  Keyword = 1,
  Type = 2,
  Func = 3,
  Str = 4,
  Num = 5,
  Comment = 6,
  Op = 7,
  Const = 8,
}

interface LangDef {
  lineComment: string;
  blockComment?: [string, string];
  str: RegExp; // sticky
  keywords: Set<string>;
  types: Set<string>;
  builtins: Set<string>;
  consts: Set<string>;
  caseInsensitive?: boolean;
  capitalizedIsType?: boolean;
}

const words = (s: string) => new Set(s.trim().split(/\s+/));

const GO: LangDef = {
  lineComment: "//",
  blockComment: ["/*", "*/"],
  str: /"(?:[^"\\\n]|\\.)*"?|`[^`]*`?|'(?:[^'\\\n]|\\.)*'?/y,
  keywords: words(`break case chan const continue default defer else fallthrough
    for func go goto if import interface map package range return select struct
    switch type var`),
  types: words(`any bool byte comparable complex64 complex128 error float32 float64
    int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr`),
  builtins: words(`append cap clear close complex copy delete imag len make max min
    new panic print println real recover`),
  consts: words(`true false nil iota`),
  capitalizedIsType: true,
};

const PY: LangDef = {
  lineComment: "#",
  str: /(?:[rRbBfFuU]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)/y,
  keywords: words(`and as assert async await break class continue def del elif else
    except finally for from global if import in is lambda nonlocal not or pass raise
    return try while with yield match case type`),
  types: words(`int float str bool bytes list dict set tuple frozenset object type
    complex bytearray memoryview Exception ValueError KeyError TypeError IndexError
    RuntimeError StopIteration TimeoutError NotImplementedError`),
  builtins: words(`print len range enumerate zip map filter sorted reversed sum min max
    abs any all isinstance issubclass iter next open repr hash id super getattr setattr
    hasattr property staticmethod classmethod round divmod`),
  consts: words(`True False None self cls`),
  capitalizedIsType: true,
};

const SQL: LangDef = {
  lineComment: "--",
  blockComment: ["/*", "*/"],
  str: /[eE]?'(?:[^']|'')*'?/y,
  keywords: words(`select from where and or not in is null as on join inner left right
    full outer cross natural lateral using group by order having limit offset fetch
    first next rows row only distinct all union intersect except insert into values
    update set delete returning create table index unique primary key foreign
    references check constraint default alter add drop column rename to cascade
    restrict if exists view materialized refresh concurrently with recursive case
    when then else end between like ilike similar asc desc nulls over partition
    window range preceding following current unbounded filter within grant revoke
    privileges usage role user schema database owner public begin commit rollback
    savepoint release transaction isolation level read committed repeatable
    serializable for share nowait skip locked explain analyze verbose buffers costs
    format timing summary conflict do nothing generated always identity stored
    function returns language trigger before after each execute procedure new old
    return declare type enum policy enable disable security tablespace sequence
    include tablesample replace temporary temp unlogged of merge matched truncate
    vacuum login password inherit noinherit connection limit valid until any some
    collate escape authorization attach detach partitions immutable stable volatile
    strict perform raise notice exception elsif loop while foreach array plpgsql
    sql cluster no action deferrable initially deferred instead also rule copy
    grouping sets rollup cube least greatest coalesce nullif cast to_char interval
    zone at local mode lock access exclusive table_name`),
  types: words(`int integer bigint smallint serial bigserial numeric decimal real double
    precision text varchar char character boolean bool date time timestamp
    timestamptz uuid json jsonb bytea inet cidr tsvector money int4 int8 void
    record setof regclass`),
  builtins: words(`count sum avg min max now row_number rank dense_rank lag lead
    first_value last_value ntile percentile_cont string_agg array_agg jsonb_agg
    json_agg jsonb_build_object jsonb_set jsonb_array_elements jsonb_each to_jsonb
    date_trunc extract lower upper length trim substring concat round gen_random_uuid
    current_setting set_config current_user session_user generate_series unnest
    pg_size_pretty pg_total_relation_size to_tsvector to_tsquery age clock_timestamp
    format_type array_length cardinality md5 random floor ceil abs split_part
    regexp_replace position left right make_interval tg_op row_to_json`),
  consts: words(`true false null current_date current_timestamp`),
  caseInsensitive: true,
};

const DEFS: Record<Lang, LangDef> = { go: GO, python: PY, sql: SQL };

const IDENT = /[A-Za-z_][A-Za-z0-9_]*/y;
const NUM = /(?:0[xX][0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)/y;
const OPS = new Set("+-*/%=<>!&|^~:?".split(""));

function at(re: RegExp, s: string, i: number): string | null {
  re.lastIndex = i;
  const m = re.exec(s);
  return m && m[0].length ? m[0] : null;
}

/** Returns one token kind per character of `src`. */
export function tokenize(src: string, lang: Lang): Uint8Array {
  const d = DEFS[lang];
  const out = new Uint8Array(src.length);
  const fill = (from: number, to: number, t: Tok) => out.fill(t, from, to);
  let i = 0;
  const n = src.length;

  while (i < n) {
    const c = src[i];

    if (c === " " || c === "\n") {
      i++;
      continue;
    }

    if (src.startsWith(d.lineComment, i)) {
      let j = src.indexOf("\n", i);
      if (j < 0) j = n;
      fill(i, j, Tok.Comment);
      i = j;
      continue;
    }

    if (d.blockComment && src.startsWith(d.blockComment[0], i)) {
      let j = src.indexOf(d.blockComment[1], i + 2);
      j = j < 0 ? n : j + d.blockComment[1].length;
      fill(i, j, Tok.Comment);
      i = j;
      continue;
    }

    // Postgres dollar quoting ($$ or $body$): mark the delimiter, keep
    // tokenizing inside so plpgsql bodies stay highlighted.
    if (lang === "sql" && c === "$") {
      const m = at(/\$[A-Za-z_]*\$/y, src, i);
      if (m) {
        fill(i, i + m.length, Tok.Keyword);
        i += m.length;
        continue;
      }
    }

    // The python prefix group (f, rb, ...) could match a bare identifier,
    // so only accept matches that really contain a quote.
    const s = at(d.str, src, i);
    if (s && /["'`]/.test(s)) {
      fill(i, i + s.length, Tok.Str);
      i += s.length;
      continue;
    }

    const prev = i > 0 ? src[i - 1] : " ";
    if (/[0-9]/.test(c) && !/[A-Za-z0-9_]/.test(prev)) {
      const m = at(NUM, src, i)!;
      fill(i, i + m.length, Tok.Num);
      i += m.length;
      continue;
    }

    const id = at(IDENT, src, i);
    if (id) {
      const key = d.caseInsensitive ? id.toLowerCase() : id;
      let t: Tok = Tok.Plain;
      // look past spaces for "(" to detect calls
      let k = i + id.length;
      while (src[k] === " ") k++;
      const call = src[k] === "(";
      const afterDot = prev === ".";

      if (!afterDot && d.consts.has(key)) t = Tok.Const;
      else if (!afterDot && d.keywords.has(key)) t = Tok.Keyword;
      else if (d.types.has(key) && !(lang === "sql" && afterDot)) t = Tok.Type;
      else if (call) t = Tok.Func;
      else if (lang === "python" && prev === "@") t = Tok.Func;
      else if (d.builtins.has(key) && !afterDot) t = Tok.Func;
      else if (d.capitalizedIsType && /^[A-Z]/.test(id)) {
        t = /^[A-Z][A-Z0-9_]+$/.test(id) ? Tok.Const : Tok.Type;
      }
      fill(i, i + id.length, t);
      i += id.length;
      continue;
    }

    if (OPS.has(c) || (lang === "python" && c === "@")) {
      out[i] = Tok.Op;
    }
    i++;
  }
  return out;
}
