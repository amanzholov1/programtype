import { loadKeyStats, makeScorer, type Scorer } from "./keystats";
import type { Snippet } from "./snippets";

/**
 * Trainers ("train" area of the top bar):
 *   keys    — 2-4 symbols at a time on big tiles, alternating; strict, not about speed
 *   words   — plain English sentences
 *   wrap    — simple words with symbols around them: Today, <we> [will]
 *   symbols / digits / mixed — code-flavoured tokens
 */
export type DrillKind = "keys" | "words" | "wrap" | "symbols" | "digits" | "mixed";
export const DRILL_KINDS: DrillKind[] = ["keys", "wrap", "words", "symbols", "digits", "mixed"];

/** Every symbol on a US keyboard (no letters / digits / space). */
export const ALL_SYMBOLS = "`~!@#$%^&*()-_=+[]{}\\|;:'\",.<>/?";
export const KEY_GROUPS = [2, 3, 4] as const;
export type KeyGroup = (typeof KEY_GROUPS)[number];

export interface DrillOpts {
  /** symbols to train; empty or missing = all */
  chars?: string;
  /** keys trainer: how many different symbols at once */
  group?: KeyGroup;
}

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

const SETS: Record<"symbols" | "digits" | "mixed", Tpl[]> = {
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

export function makeDrill(kind: DrillKind, opts: DrillOpts = {}, lines = 8, width = 52): Snippet {
  const chars = selected(opts.chars);
  const sc0 = makeScorer(loadKeyStats());
  const sc = sc0.strokes >= 300 ? sc0 : null;
  const base = { id: `drill/${kind}`, lang: "go" as const, title: `${kind} drill`, level: 1 as const, drill: true };
  if (kind === "keys") return { ...base, tags: ["keys"], code: keySequence(chars, opts.group ?? 2, sc), tiles: true, strict: true, plain: true };
  if (kind === "words") return { ...base, tags: ["words"], code: sentences(5), plain: true };
  if (kind === "wrap") return { ...base, tags: ["wrap"], code: wrapped(chars, 5, 46, sc), plain: true };

  // code-flavoured tokens; with a symbol selection, only templates that use it
  let tpls = SETS[kind];
  if (opts.chars && kind !== "digits") {
    const f = tpls.filter((t) => [...t()].some((c) => chars.includes(c)));
    if (f.length >= 3) tpls = f;
  }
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
  return { ...base, tags: [kind, sc ? "adaptive" : "random"], code: out.join("\n") };
}

/* ---------- keys: a few symbols, again and again ---------- */

const selected = (chars?: string) => {
  const set = [...new Set([...(chars ?? "")].filter((c) => ALL_SYMBOLS.includes(c)))].join("");
  return set || ALL_SYMBOLS;
};

/** Weighted pick: weak keys (per your key stats) come up more often. */
function pickWeighted(pool: string[], sc: Scorer | null): string {
  const w = pool.map((c) => (sc ? sc.char(c) ** 2 : 1));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) if ((r -= w[i]) <= 0) return pool[i];
  return pool[pool.length - 1];
}

/**
 * One round = `group` different symbols, 12 presses, every symbol at least
 * twice, never the same symbol three times in a row.
 */
export function keySequence(chars: string, group: number, sc: Scorer | null, len = 12): string {
  const pool = [...chars];
  const n = Math.min(group, pool.length);
  const picked: string[] = [];
  while (picked.length < n) {
    const c = pickWeighted(pool.filter((x) => !picked.includes(x)), sc);
    picked.push(c);
  }
  if (n === 1) return picked[0].repeat(Math.min(len, 6));
  for (;;) {
    const seq: string[] = [];
    // start with a clean cycle so the pattern is visible: ` ~ ` ~
    for (let i = 0; i < len; i++) {
      if (i < n * 2) seq.push(picked[i % n]);
      else {
        let c = picked[Math.floor(Math.random() * n)];
        if (seq[i - 1] === c && seq[i - 2] === c) c = picked.find((x) => x !== c)!;
        seq.push(c);
      }
    }
    if (picked.every((c) => seq.filter((x) => x === c).length >= 2)) return seq.join("");
  }
}

/* ---------- words: plain sentences ---------- */

// Simple, original sentences: common words, no symbols beyond , . ? '
const SENTENCES = [
  "The morning was quiet and the coffee was still warm.",
  "We walked to the river and sat on the old bench.",
  "Every small step counts when you learn something new.",
  "She opened the window and let the cold air in.",
  "Our team will meet again next week to plan the release.",
  "He forgot his keys, so he waited for us by the door.",
  "Good habits are built one day at a time.",
  "The train was late, but nobody seemed to mind.",
  "Write the test first, then make it pass.",
  "Can you send me the notes from the last meeting?",
  "The cat slept all day in the sun by the window.",
  "We need more time to finish the new design.",
  "A clear plan makes hard work feel lighter.",
  "They built a small house near the edge of the forest.",
  "Please read the error message before you ask for help.",
  "The city looks different when it rains at night.",
  "I like to keep my desk clean and my code simple.",
  "Most bugs hide in the places you trust the most.",
  "The children played in the park until it got dark.",
  "Slow is smooth, and smooth becomes fast over time.",
  "He reads a few pages every evening before bed.",
  "The server went down, so we rolled back the change.",
  "Bring a jacket, the wind is strong near the sea.",
  "Our new office has a great view of the mountains.",
  "Short names are fine when the scope is small.",
  "She drew a map of the town on a piece of paper.",
  "We should ask the users what they really need.",
  "The bread was fresh and the soup was hot.",
  "Take a break when your hands start to feel tired.",
  "The best tools are the ones you forget you are using.",
  "It took a while, but the old bike finally works again.",
  "Look at the keys only when you really have to.",
  "Three friends shared a long table at the small cafe.",
  "The report is ready, but the charts need more work.",
  "Keep your wrists relaxed and your fingers on the home row.",
  "A good question is often half of the answer.",
  "The garden is full of flowers this time of year.",
  "We moved the meeting to Friday at ten.",
  "Every line of code is a small promise to the next reader.",
  "The music was loud, so we went outside to talk.",
  "Learning to type well pays off for the rest of your life.",
  "The road ahead was long, but the view was worth it.",
  "Do not rush, accuracy comes first and speed follows.",
  "Our neighbor grows tomatoes on her tiny balcony.",
  "Delete the old branch once the change is merged.",
  "The lights in the hall turned on one by one.",
  "Why does the build pass on my machine but not on yours?",
  "Fresh snow covered the streets before anyone woke up.",
  "The new version is faster and uses less memory.",
  "Tea or coffee, it is always better with a friend.",
];

export function sentences(n: number): string {
  const pool = [...SENTENCES];
  const out: string[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out.join("\n");
}

/* ---------- wrap: symbols around simple words ---------- */

const WORDS = (
  "time day way year work life hand part place case week point home water room money story fact month " +
  "lot right study book eye job word side kind head house friend hour game line end city name team idea " +
  "door face car tree road sun moon rain wind fire light code test data file list key value plan note " +
  "today we will can go see make take come know get give find tell ask use try call keep let begin seem " +
  "help show hear play run move live hold bring write sit stand lose pay meet " +
  "good new first last long great little own other old big high small large next early young " +
  "now then here there soon still just also only very well back up down in out on off over"
).split(" ");

const w = () => pick(WORDS);
const num = () => String(int(1, 99));

/** How each symbol appears around words; pairs bring their partner. */
const WRAP: Record<string, (() => string)[]> = {
  "`": [() => `\`${w()}\``],
  "~": [() => `~${w()}`, () => `${w()}~`],
  "!": [() => `${w()}!`, () => `!${w()}`],
  "@": [() => `@${w()}`, () => `${w()}@${w()}`],
  "#": [() => `#${w()}`, () => `#${num()}`],
  $: [() => `$${w()}`, () => `$${num()}`],
  "%": [() => `${num()}%`, () => `%${w()}`],
  "^": [() => `^${w()}`, () => `${w()}^${int(2, 9)}`],
  "&": [() => `${w()} & ${w()}`, () => `&${w()}`],
  "*": [() => `*${w()}*`, () => `${w()}*`],
  "(": [() => `(${w()})`],
  ")": [() => `(${w()})`],
  "-": [() => `${w()}-${w()}`, () => `-${w()}`],
  _: [() => `${w()}_${w()}`, () => `_${w()}`],
  "=": [() => `${w()}=${w()}`, () => `${w()} = ${w()}`],
  "+": [() => `${w()}+${w()}`, () => `+${num()}`],
  "[": [() => `[${w()}]`],
  "]": [() => `[${w()}]`],
  "{": [() => `{${w()}}`],
  "}": [() => `{${w()}}`],
  "\\": [() => `${w()}\\${w()}`],
  "|": [() => `${w()}|${w()}`, () => `|${w()}|`],
  ";": [() => `${w()};`],
  ":": [() => `${w()}:`, () => `${w()}: ${w()}`],
  "'": [() => `'${w()}'`, () => `${w()}'s`],
  '"': [() => `"${w()}"`],
  ",": [() => `${w()},`],
  ".": [() => `${w()}.`, () => `${w()}.${w()}`],
  "<": [() => `<${w()}>`, () => `${w()} < ${num()}`],
  ">": [() => `<${w()}>`, () => `${w()} > ${num()}`],
  "/": [() => `${w()}/${w()}`],
  "?": [() => `${w()}?`],
};

/**
 * Lines of simple words, about half of them wrapped in symbols. Every chosen
 * symbol shows up at least once (shuffled), the rest lean towards weak keys.
 */
export function wrapped(chars: string, lines: number, width: number, sc: Scorer | null): string {
  const pool = [...chars];
  const must = [...pool].sort(() => Math.random() - 0.5);
  const token = () => {
    if (Math.random() < 0.45) return w();
    const c = must.length ? must.pop()! : pickWeighted(pool, sc);
    return pick(WRAP[c])();
  };
  const out: string[] = [];
  for (let l = 0; l < lines || must.length; l++) {
    const words: string[] = [];
    let len = 0;
    while (len < width) {
      let tk = token();
      // nothing the caret would skip: no comment openers
      while (/\/\/|\/\*/.test(`${words[words.length - 1] ?? ""} ${tk}`)) tk = w();
      words.push(tk);
      len += tk.length + 1;
    }
    // sentence-like start: Today, <we> [will]
    words[0] = words[0].replace(/^[a-z]/, (c) => c.toUpperCase());
    out.push(words.join(" "));
  }
  return out.join("\n");
}
