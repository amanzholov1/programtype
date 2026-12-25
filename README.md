# programtype

Typing trainer for real code: Go, Python and PostgreSQL.

**▶ https://amanzholov1.github.io/programtype/**

- 47 complete programs and queries (worker pool, functional options, own
  Vector / HashMap, LRU, context, HTTP middleware, window functions,
  recursive CTE, EXPLAIN ANALYZE, RLS, partitioning, PL/pgSQL…), each one
  checked: `go vet`, Python, and every SQL file executed in Postgres 17
- modes: whole file, one function / statement, weak keys, symbols & digits drill
- indentation and comments are skipped, wrong keys are inserted in red and
  must be deleted, corrections stay highlighted
- per-key stats with a keyboard heatmap, progress charts, run replay
- zen mode, command palette (`ctrl+k`), themes, fonts, interface in
  English / Русский / Қазақша, works on phones

## Develop

```sh
npm install
npm run dev              # http://localhost:5173
npm test                 # engine, tokenizer, fragments, touch input
npm run check:snippets   # go vet, python, SQL in Postgres (needs docker)
npm start                # production build + preview
```

Snippets live in `snippets/<lang>/` as plain source files with a short
metadata header (`@title`, `@level`, `@tags`).
