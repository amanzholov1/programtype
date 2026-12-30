# programtype

Typing trainer for real code (monkeytype-style feel). Languages: Go, Python, PostgreSQL.
Personal use first, public later. Vite + vanilla TypeScript, no framework, on purpose:
the hot path (one keystroke → DOM update) must stay allocation-light and layout-free.

## Commands

- `npm run dev` — dev server on :5173
- `npm run dev:phone` — same, reachable from other devices on the LAN (to test on a phone)
- `npm start` / `npm run start:phone` — production build + preview on :5173 (same origin as dev,
  so localStorage data carries over). Use this for daily typing: 8 requests instead of ~80.
- `npm test` — vitest (engine, tokenizer, snippet parsing)
- `npm run build` — `tsc --noEmit` + vite build
- `npm run check:snippets [go|python|sql]` — proves every snippet is valid code:
  gofmt + go vet, py_compile, and each SQL file executed in a fresh DB cloned from
  `scripts/sql-fixture.sql` inside a `postgres:17-alpine` container (needs Docker).
  Also enforces max 80 columns (tabs count as 4).

## Deploy

Live at https://amanzholov1.github.io/programtype/ (repo amanzholov1/programtype, public).
Every push to `main` runs `.github/workflows/deploy.yml`: typecheck + tests, snippet checks
(go, python, SQL in Postgres), build with `BASE=/programtype/`, deploy to GitHub Pages.
A failing check blocks the deploy. Commits use the GitHub noreply email (repo-local git config).

## Layout

- `snippets/{go,python,sql}/NN-name.{go,py,sql}` — the content. Loaded with
  `import.meta.glob` (eager, raw). Leading metadata comment lines are stripped:
  `// @title:`, `// @level: 1|2|3`, `// @tags: a, b` (`#` for python, `--` for sql).
  `NN-` prefix only orders files; id is `lang/name`.
- `src/engine.ts` — pure typing state machine. Skip mask = chars the caret jumps over
  (indentation, blank lines, optionally comments + whitespace around them).
  Rules: only Enter leaves a line; Enter mid-line never advances. A wrong key is inserted as an
  "extra" in front of the expected char (line shifts right, max 12); while extras are pending
  every key is an extra (`cascade` stroke, ignored by key stats) until backspaced.
  Strict mode never inserts: the wrong key only flashes. The k-th extra of a run marks the k-th
  char from the caret (same line) as missed, so the whole run shows yellow ("fixed") once retyped.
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
  needs 300 recorded keystrokes first) / drill.
- Header is a grid: row 1 = logo · `#area` (code / train switch) · icons; row 2 = `#bar`, the
  current area's options, centered, wrapping instead of overflowing. On phones `#area` starts
  row 2 and the bar scrolls sideways. One click handler on `#top` serves both.
- Top bar has two areas: **code** (languages, levels, file / fragment / weak) and **train**
  (`settings.mode === "drill"`, trainer in `settings.drill`). Leaving train restores
  `settings.codeMode`.
- `src/drills.ts` — trainers. `keys`: 2-4 symbols (`settings.keysGroup`) on big tiles
  (`Snippet.tiles`, always strict, no wpm shown); `words`: unrelated words from the 1k / 5k /
  10k / 15k most common English words (`settings.wordList`), leaning on `settings.wordFocus`
  letters; `sentences`: plain sentences (`src/sentences.ts`,
  original); `wrap`: words from the same lists with symbols around them, every chosen symbol
  at least once;
  `symbols` / `digits` / `mixed`: code-like tokens. Symbol choice: `settings.trainChars`
  ("" = all 32 of `ALL_SYMBOLS`), picked in `openCharPicker`. Weighted towards weak keys after
  300 keystrokes. Drill ids are `drill/<kind>`; results carry `drill: true`. `Snippet.plain`
  turns off syntax colors and comment skipping.
  Templates must not produce anything the skip mask hides (e.g. `/* */`): a test checks it.
- `src/wordlist.ts` — `src/words/en.txt` (15k words, most frequent first, CC BY-SA 4.0 from
  wordfreq, see `src/words/LICENSE.md`; regenerate with `scripts/gen-words.py`) is a lazy
  chunk. After `#rare` it carries a tail of extra clean words so j / q / x / z have ≥400 words
  each; the 1k-15k lists never use it. Words are drawn from shuffled decks (no repeat until the
  list is used up). Priority letters: ~65% of words, split equally between the chosen letters;
  a letter with <60 words in the chosen list borrows from bigger lists, then the rare tail.
  A drill built before the list arrives is tagged `fallback` and swapped once it loads.
- Font size has a stepper on the top bar (`#fs-dec` / `#fs-inc`) besides the settings modal.
- Input is taken literally (`e.key`): a non-latin layout is an error + toast, never remapped.
- Engine keeps `events` (raw input log) for replays and `wasErr`/`isFixed` for corrected chars. Replays feed `events` back through the
  same `TypingView.apply` path as live typing.
- `src/sqlcase.ts` — `settings.sqlCase`: "upper" = SQL exactly as written in the file; "lower"
  rewrites only keyword/type/const tokens (strings, identifiers untouched). Applied at display
  time via `codeFor()`, so ids, results and fragments are shared between both cases.
- CSS animations restart by flipping between `-a`/`-b` classes (no forced reflow).
- Live wpm / acc / clock: one rAF loop while running (`updateLive`): numbers ease towards the
  target, wpm averages over ≥2s (no opening spike), the clock flips exactly on the second, and
  the DOM is written only when a shown digit changes. On-screen keyboard skips DOM work when the
  next key / finger hint is unchanged; keys are `contain`-ed and only `transform` transitions.
- Caret glide (`settings.smoothCaret`: off / fast / medium / slow = 0 / 85 / 110 / 150 ms, soft
  in-out like monkeytype): fast typing reads as one continuous slide. Old boolean saves migrate.
- Smoothness: `update()` changes state synchronously, then `smoothly()` redraws inside a View
  Transition (crossfade), except mid-run or with reduced motion. Modals animate out (`.closing`).
  The settings modal toggles classes in place (re-renders only for a UI-language change).
- `src/ui.ts` — result screen (SVG chart, trouble keys), picker / settings modals, modal helpers.
- `src/statsview.ts` — stats modal: overview, progress charts, keyboard heatmap + weak lists.
  The heatmap draws the user's `settings.kbLayout` from `buildLayout()`; each char's stats go
  to the key `keyMap()` assigns it (modifiers are drawn without stats).
- `src/storage.ts` — localStorage: `pt:settings`, `pt:results`, plus `pt:keys` (keystats.ts).
  Runs under 10 strokes or above 300 wpm are not saved.
- `src/themes.ts` — themes as data, applied as CSS variables. `light: true` marks light themes
  (adds `html.light`, which retunes error/correction boxes). Default: "jetbrains dark", or
  "jetbrains light" on first visit when the OS prefers light. The sun/moon button flips between
  the last used dark and light theme (`settings.darkTheme` / `lightTheme`).
- `src/fonts.ts` — selectable monospace fonts (@fontsource), size / line-count option lists.
  Changing font waits for `document.fonts.load` before re-measuring the char width.
- `src/i18n.ts` — UI strings in en / ru / kk. `t(key, vars)`; static markup uses
  `data-i18n` / `data-i18n-title`. ru and kk are typed `Record<Key, string>`, so a missing
  translation is a compile error. Code, snippet titles and key names are never translated.
- Wide lines (big fonts) scroll horizontally with the caret (`TypingView.sx`).
- `src/keyboard.ts` — on-screen keyboard for touch typists (`settings.keyboard`). Physical forms
  `ansi | iso | mac-ansi | mac-iso` as key-unit geometry (15u wide, tests check rows / overlaps /
  every ASCII char has a key); legends are always US/ABC. Highlights the next key + shift (other
  hand) in its finger's color, flashes the pressed key (`e.code`) green/red. Driven by
  `TypingView.onStep` / `expected` ("\b" while extras wait). Pressing IntlBackslash (ISO-only key)
  switches an ANSI layout to ISO. `fitLines()` in main.ts caps the line count so code + keyboard
  fit the window (never changes the saved setting).
- Touch: `src/ime.ts` reads on-screen keyboards from a hidden textarea by diffing each `input`
  event (Android sends keydown as "Unidentified"; IME composition is respected). Keys with a
  real keydown are handled + preventDefault-ed there, so nothing is typed twice. On phones
  (<640px) font size is capped at 15px and `fitLines()` fits the line count to the screen (it
  shrinks when the phone keyboard opens); saved settings untouched. `.touch-bar` buttons
  replace esc / shift+enter / ctrl+o. The on-screen keyboard (`.osk`, not `.kb`: that class is
  the stats heatmap) and its button are hidden on touch screens.
- Zen: `#btn-zen` in the top icons enters it; `#zen-exit` (fixed corner button, only shown in
  zen, faint while typing) leaves it. Also in the palette and settings.
- Keys: esc restart, shift+enter next, ctrl/⌘+o snippets, ctrl/⌘+k palette. Tab is swallowed
  (never restarts: it's pressed by habit when typing code).

## Snippet rules

- Full, runnable programs (Go starts with `package main`; Python has `__main__`).
- Teach useful patterns (worker pool, options, own Vector/HashMap, LRU, RLS, EXPLAIN...).
- SQL snippets run against the fixture tables: customers, products, orders, order_items,
  employees, events. Roles they create must be added to the DROP ROLE line in the check script.
- Run `npm run check:snippets` after adding or editing any snippet.
