import { loadKeyStats, makeScorer, type Scorer } from "./keystats";
import type { Snippet } from "./snippets";

export type DrillKind = "symbols" | "digits" | "mixed";
export const DRILL_KINDS: DrillKind[] = ["symbols", "digits", "mixed"];

// Short code-flavoured drills for the keys that slow programmers down.
// Each template builds one token; the drill is lines of random tokens,
// biased towards the keys you miss or type slowly (once there is data).

const IDS = ["id", "user", "ctx", "err", "buf", "key", "val", "idx", "req", "res", "cfg", "db", "row", "n", "i", "x", "y", "ok", "tmp", "out", "map", "cache", "node", "next"];
const TYPES = ["T", "K", "V", "int", "str", "Node", "User", "any"];

const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const int = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));
const id = () => pick(IDS);
const ty = () => pick(TYPES);
const pad2 = (n: number) => String(n).padStart(2, "0");

type Tpl = () => string;

const SYMBOLS: Tpl[] = [
  () => `${id()}[${id()}]`,
  () => `{${id()}: ${id()}}`,
  () => `(${id()}, ${id()})`,
  () => `${ty()}<${ty()}>`,
  () => `${id()} != ${id()}`,
  () => `${id()} == ${id()}`,
  () => `${id()} := ${id()}`,
  () => `${id()} -> ${id()}`,
  () => `${id()} => ${id()}`,
  () => `&${id()}`,
  () => `*${id()}`,
  () => `${id()} |= ${id()}`,
  () => `${id()} && !${id()}`,
  () => `${id()} || ${id()}`,
  () => `"${id()}"`,
  () => `'${id()[0]}'`,
  () => `\`${id()}\``,
  () => `~/${id()}`,
  () => `${id()} % ${id()}`,
  () => `${id()} ^ ${id()}`,
  () => `${id()}_${id()}`,
  () => `--${id()}`,
  () => `${id()} += ${id()}`,
  () => `"${id()}\\n"`,
  () => `/${id()}/${id()}`,
  () => `${id()} <= ${id()}`,
  () => `${id()} >= ${id()}`,
  () => `#{${id()}}`,
  () => `@${id()}`,
  () => `$${id()}`,
  () => `${id()}?.${id()}`,
  () => `[${id()}...]`,
  () => `${id()}::${ty()}`,
  () => `|${id()}|`,
  () => `${id()} << ${int(1, 8)}`,
  () => `${id()}++`,
  () => `${id()}\\${id()}`,
  () => `(*${id()}).${id()}`,
  () => `${id()}[:${id()}]`,
  () => `{"${id()}": ${id()}}`,
  () => `!(${id()} > ${id()})`,
  () => `[]${ty()}{}`,
  () => `map[${ty()}]${ty()}`,
];

const DIGITS: Tpl[] = [
  () => String(int(0, 9999)),
  () => `0x${int(16, 65535).toString(16).toUpperCase()}`,
  () => `${int(0, 99)}.${int(0, 99)}`,
  () => `${int(1, 9)}_${String(int(0, 999)).padStart(3, "0")}`,
  () => `[${int(0, 9)}:${int(10, 99)}]`,
  () => `${int(1990, 2030)}-${pad2(int(1, 12))}-${pad2(int(1, 28))}`,
  () => `${int(10, 192)}.${int(0, 255)}.${int(0, 255)}.${int(1, 254)}`,
  () => `:${int(1000, 9999)}`,
  () => `${int(1, 999)}ms`,
  () => `${int(1, 9)}e${int(2, 9)}`,
  () => `v${int(0, 9)}.${int(0, 20)}.${int(0, 50)}`,
  () => `(${int(0, 99)}, ${int(0, 99)})`,
  () => `${int(0, 100)}%`,
  () => `-${int(1, 999)}`,
  () => `${pad2(int(0, 23))}:${pad2(int(0, 59))}`,
  () => String(int(10000, 99999)),
];

const SETS: Record<DrillKind, Tpl[]> = {
  symbols: SYMBOLS,
  digits: DIGITS,
  mixed: [...SYMBOLS, ...DIGITS],
};

// Weight of a template = how weak you are on its non-letter chars.
function weight(sample: string, sc: Scorer | null): number {
  if (!sc) return 1;
  let w = 0;
  let n = 0;
  for (const c of sample) {
    if (/[a-z]/i.test(c)) continue;
    w += sc.char(c);
    n++;
  }
  return n ? (w / n) ** 3 : 1;
}

export function makeDrill(kind: DrillKind, lines = 8, width = 52): Snippet {
  const tpls = SETS[kind];
  const sc0 = makeScorer(loadKeyStats());
  const sc = sc0.strokes >= 300 ? sc0 : null;
  const weights = tpls.map((t) => weight(t(), sc));
  const total = weights.reduce((a, b) => a + b, 0);
  const choose = () => {
    let r = Math.random() * total;
    for (let i = 0; i < tpls.length; i++) {
      r -= weights[i];
      if (r <= 0) return tpls[i]();
    }
    return tpls[tpls.length - 1]();
  };

  const out: string[] = [];
  for (let l = 0; l < lines; l++) {
    let line = choose();
    while (line.length < width) line += ` ${choose()}`;
    out.push(line);
  }
  return {
    id: `drill/${kind}`,
    lang: "go",
    title: `${kind} drill`,
    level: 1,
    tags: [kind, sc ? "adaptive" : "random"],
    code: out.join("\n"),
    drill: true,
  };
}
