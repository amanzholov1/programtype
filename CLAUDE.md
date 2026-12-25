# programtype

Typing trainer for real code (monkeytype-style feel). Languages: Go, Python, PostgreSQL.
Personal use first, public later. Vite + vanilla TypeScript, no framework, on purpose:
the hot path (one keystroke → DOM update) must stay allocation-light and layout-free.

## Commands

- `npm run dev` — dev server on :5173
- `npm test` — vitest (engine, tokenizer, snippet parsing)
- `npm run build` — `tsc --noEmit` + vite build
- `npm run check:snippets [go|python|sql]` — proves every snippet is valid code:
  gofmt + go vet, py_compile, and each SQL file executed in a fresh DB cloned from
  `scripts/sql-fixture.sql` inside a `postgres:17-alpine` container (needs Docker).
  Also enforces max 80 columns (tabs count as 4).

## Layout

- `snippets/{go,python,sql}/NN-name.{go,py,sql}` — the content. Loaded with
  `import.meta.glob` (eager, raw). Leading metadata comment lines are stripped:
  `// @title:`, `// @level: 1|2|3`, `// @tags: a, b` (`#` for python, `--` for sql).
  `NN-` prefix only orders files; id is `lang/name`.
- `src/engine.ts` — pure typing state machine. Skip mask = chars the caret jumps over
  (indentation, blank lines, optionally comments + whitespace around them).
  Rules: only Enter leaves a line; Enter mid-line never advances; strict mode blocks on errors.
- `src/highlight.ts` — tiny per-language regex tokenizer → one token kind per char.
- `src/typing.ts` — renders spans once per snippet, then only re-classes changed spans.
  Caret/scroll positions are arithmetic (col × char width, line × line height); never read
  layout per keystroke. Maps physical keys to US layout so Cyrillic layout still works.
- `src/stats.ts` — wpm (correct chars / 5 / min), raw, accuracy, per-second series, consistency.
- `src/fragments.ts` — splits a snippet into drills (Go top-level decls, Python def/class with long
  classes split into methods, SQL statements keeping `$$` bodies and BEGIN…COMMIT together).
  Fragment ids are `lang/name@N`; tiny pieces merge with neighbours (min 3 non-blank lines).
- `src/keystats.ts` — per-char and per-bigram [tries, misses, ms, timed] from keystrokes
  (gaps > 1.5s ignored). Scorer: 1.0 = your average, smoothed towards the mean. Drives weak mode.
- Modes (`settings.mode`): file / fragment / weak (top 10 weakest fragments, weighted pick;
  needs 300 recorded keystrokes first).
- `src/ui.ts` — result screen (SVG chart, trouble keys), picker / settings modals, modal helpers.
- `src/statsview.ts` — stats modal: overview, progress charts, keyboard heatmap + weak lists.
- `src/storage.ts` — localStorage: `pt:settings`, `pt:results`, plus `pt:keys` (keystats.ts).
  Runs under 10 strokes or above 300 wpm are not saved.
- `src/themes.ts` — themes as data, applied as CSS variables.

## Snippet rules

- Full, runnable programs (Go starts with `package main`; Python has `__main__`).
- Teach useful patterns (worker pool, options, own Vector/HashMap, LRU, RLS, EXPLAIN...).
- SQL snippets run against the fixture tables: customers, products, orders, order_items,
  employees, events. Roles they create must be added to the DROP ROLE line in the check script.
- Run `npm run check:snippets` after adding or editing any snippet.
