#!/usr/bin/env bash
# Verifies every snippet is real, working code:
#   go     -> gofmt + go vet (+ go build)
#   python -> py_compile
#   sql    -> runs each file in a fresh database cloned from a seeded
#             template inside a throwaway postgres container (needs docker)
# Also enforces max line length so snippets fit the editor without scrolling.
#
# usage: scripts/check-snippets.sh [go|python|sql|all]
set -uo pipefail
cd "$(dirname "$0")/.."

what="${1:-all}"
fail=0
MAX=80

say() { printf "\033[1;36m==> %s\033[0m\n" "$*"; }
bad() { printf "\033[1;31mFAIL\033[0m %s\n" "$*"; fail=1; }

check_len() {
  awk -v max="$MAX" '{ gsub(/\t/, "    "); if (length($0) > max) { print FILENAME ":" FNR ": " length($0) " cols"; err=1 } } END { exit err }' "$@" \
    || bad "lines longer than $MAX columns"
}

if [[ $what == all || $what == go ]]; then
  say "go"
  unformatted=$(gofmt -l snippets/go)
  [[ -n $unformatted ]] && bad "gofmt: $unformatted"
  for f in snippets/go/*.go; do
    go vet "$f" >/dev/null 2>&1 || { bad "$f"; go vet "$f"; }
  done
  check_len snippets/go/*.go
fi

if [[ $what == all || $what == python ]]; then
  say "python"
  for f in snippets/python/*.py; do
    python3 -I -m py_compile "$f" 2>/dev/null || { bad "$f"; python3 -I -m py_compile "$f"; }
  done
  find snippets/python -name __pycache__ -type d -exec rm -rf {} +
  check_len snippets/python/*.py
fi

if [[ $what == all || $what == sql ]]; then
  say "sql (postgres in docker)"
  check_len snippets/sql/*.sql
  if ! docker info >/dev/null 2>&1; then
    bad "docker is not running: sql snippets were not executed"
  else
    name="programtype-pg-check"
    docker rm -f "$name" >/dev/null 2>&1
    docker run -d --rm --name "$name" -e POSTGRES_PASSWORD=pg postgres:17-alpine >/dev/null
    for _ in $(seq 1 60); do
      docker exec "$name" pg_isready -U postgres >/dev/null 2>&1 && break
      sleep 0.5
    done
    sleep 1
    psql() { docker exec -i "$name" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
    psql -c "CREATE DATABASE fixture" >/dev/null
    psql -d fixture <scripts/sql-fixture.sql >/dev/null || bad "fixture failed"
    for f in snippets/sql/*.sql; do
      psql -c "CREATE DATABASE t TEMPLATE fixture" >/dev/null
      if ! out=$(psql -d t <"$f" 2>&1 >/dev/null); then
        bad "$f"
        echo "$out" | head -5
      fi
      psql -c "DROP DATABASE t" >/dev/null
      # roles are cluster-wide: drop the ones snippets create
      psql -c "DROP ROLE IF EXISTS app_readonly, app_writer, analyst, api_service, tenant_user" >/dev/null 2>&1
    done
    docker rm -f "$name" >/dev/null
  fi
fi

if [[ $fail == 0 ]]; then
  printf "\033[1;32mall snippets ok\033[0m\n"
fi
exit $fail
