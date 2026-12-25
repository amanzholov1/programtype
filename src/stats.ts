import type { Keystroke } from "./engine";

export interface Point {
  s: number;
  wpm: number;
  raw: number;
  err: number;
}

export interface Result {
  wpm: number;
  raw: number;
  acc: number;
  consistency: number;
  timeMs: number;
  correct: number;
  errors: number;
  strokes: number;
  series: Point[];
}

const perMin = (chars: number, ms: number) => (ms > 0 ? chars / 5 / (ms / 60000) : 0);

export function liveWpm(correct: number, startAt: number, now: number) {
  return Math.round(perMin(correct, now - startAt));
}

export function liveAcc(strokes: Keystroke[]) {
  if (!strokes.length) return 100;
  let ok = 0;
  for (const s of strokes) if (s.ok) ok++;
  return Math.floor((ok / strokes.length) * 100);
}

// Maps coefficient of variation to 0..100 (same curve monkeytype popularised).
function kogasa(cv: number) {
  return 100 * (1 - Math.tanh(cv + cv ** 3 / 3 + cv ** 5 / 5));
}

export function computeResult(strokes: Keystroke[], correct: number, timeMs: number): Result {
  const total = strokes.length;
  let okCount = 0;
  for (const s of strokes) if (s.ok) okCount++;

  const secs = Math.max(1, Math.ceil(timeMs / 1000));
  const series: Point[] = [];
  let k = 0;
  let cumOk = 0;
  for (let s = 1; s <= secs; s++) {
    const end = Math.min(s * 1000, timeMs);
    const bucketLen = end - (s - 1) * 1000;
    let n = 0;
    let err = 0;
    while (k < total && strokes[k].t <= end) {
      n++;
      if (strokes[k].ok) cumOk++;
      else err++;
      k++;
    }
    series.push({
      s,
      wpm: Math.round(perMin(cumOk, end)),
      raw: Math.round(perMin(n, Math.max(bucketLen, 250))),
      err,
    });
  }

  const raws = series.map((p) => p.raw);
  const mean = raws.reduce((a, b) => a + b, 0) / raws.length;
  const sd = Math.sqrt(raws.reduce((a, b) => a + (b - mean) ** 2, 0) / raws.length);
  const consistency = mean > 0 ? Math.max(0, Math.round(kogasa(sd / mean))) : 0;

  return {
    wpm: Math.round(perMin(correct, timeMs)),
    raw: Math.round(perMin(total, timeMs)),
    acc: total ? Math.round((okCount / total) * 1000) / 10 : 100,
    consistency,
    timeMs,
    correct,
    errors: total - okCount,
    strokes: total,
    series,
  };
}
