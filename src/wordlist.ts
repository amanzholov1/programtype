// English word lists for the words / symbols-in-words trainers, monkeytype
// style: the 1k / 5k / 10k / 15k most frequent words (src/words/en.txt,
// most frequent first; see src/words/LICENSE.md). The file is a lazy chunk:
// it only downloads when a trainer needs it.

export const WORD_LISTS = [1000, 5000, 10000, 15000] as const;
export type WordList = (typeof WORD_LISTS)[number];
export const wordListLabel = (n: number) => `${n / 1000}k`;

// until the list arrives (first visit, a few ms): simple words, never empty
const FALLBACK = (
  "time day way year work life hand part place case week point home water room money story fact month " +
  "lot right study book eye job word side kind head house friend hour game line end city name team idea " +
  "door face car tree road sun moon rain wind fire light code test data file list key value plan note " +
  "today we will can go see make take come know get give find tell ask use try call keep let begin seem " +
  "help show hear play run move live hold bring write sit stand lose pay meet " +
  "good new first last long great little own other old big high small large next early young " +
  "now then here there soon still just also only very well back up down in out on off over"
).split(" ");

let words: string[] | null = null;
/** extra words with j / q / x / z, after "#rare" in the file: only priority letters use them */
let rare: string[] = [];
let loading: Promise<string[]> | null = null;

export const wordsReady = () => words !== null;

export function loadWordList(): Promise<string[]> {
  loading ??= import("./words/en.txt?raw").then((m) => {
    const [main, tail = ""] = m.default.split("#rare");
    rare = tail.split("\n").filter(Boolean);
    return (words = main.split("\n").filter(Boolean));
  });
  return loading;
}

/**
 * Draws without replacement: a word comes back only after every other word of
 * the list has been used, so repeats are rare (1k words = ~15 runs apart).
 */
class Deck {
  private cards: string[] = [];
  constructor(private source: () => string[]) {}
  draw(): string {
    if (!this.cards.length) {
      const src = this.source();
      this.cards = src.slice();
      for (let i = this.cards.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
      }
    }
    return this.cards.pop()!;
  }
}

const listOf = (size: WordList) => (words ? words.slice(0, size) : FALLBACK);

// decks persist between runs: one per list, and one per (list, focus letter)
const decks = new Map<string, Deck>();
function deck(key: string, source: () => string[]): Deck {
  let d = decks.get(key);
  if (!d) decks.set(key, (d = new Deck(source)));
  return d;
}

/** Fewer words than this with a focus letter: borrow from the bigger lists. */
const MIN_PER_LETTER = 60;

/** Words of the list containing `c`; topped up from larger lists when rare (j, q, x, z). */
function withLetter(size: WordList, c: string): string[] {
  const all = words ?? FALLBACK;
  const f = listOf(size).filter((w) => w.includes(c));
  if (f.length >= MIN_PER_LETTER || !words) return f.length ? f : all.filter((w) => w.includes(c));
  // next most frequent words with the letter, beyond the chosen list, then the rare tail
  for (const w of [...all.slice(size), ...rare]) {
    if (f.length >= MIN_PER_LETTER) break;
    if (w.includes(c)) f.push(w);
  }
  return f;
}

/** Share of words that come from the focus letters. */
export const FOCUS_SHARE = 0.65;

/**
 * Next word. With focus letters, about two thirds of the words contain one of
 * them, and every chosen letter gets an equal share: a common letter (w) never
 * crowds out rare ones (q, z, x).
 */
export function nextWord(size: WordList, focus = ""): string {
  const ready = words ? size : "fallback";
  const letters = [...new Set(focus)].filter((c) => /[a-z]/.test(c));
  if (letters.length && Math.random() < FOCUS_SHARE) {
    const c = letters[Math.floor(Math.random() * letters.length)];
    const d = deck(`${ready}|${c}`, () => withLetter(size, c));
    return d.draw();
  }
  return deck(`${ready}`, () => listOf(size)).draw();
}
