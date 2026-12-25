#!/usr/bin/env bash
# Verifies every snippet is real, working code:
#   go     -> gofmt + go vet
#   python -> py_compile
#   sql    -> runs each file in a fresh database cloned from a seeded
#             template inside a throwaway postgres container (needs docker),
#             both as written and with lower-case keywords (the sqlCase setting)
# Also enforces max line length so snippets fit the editor without scrolling.
#
# usage: scripts/check-snippets.sh [go|python|sql|all]
#   FILES="snippets/go/a.go ..."  limit go/python checks to these files
#   SKIP_SQL_IF_NO_DOCKER=1       warn instead of failing when docker is down
set -uo pipefail
cd "$(dirname "$0")/.."

what="${1:-all}"
fail=0
MAX=80

say() { printf "\033[1;36m==> %s\033[0m\n" "$*"; }
bad() { printf "\033[1;31mFAIL\033[0m %s\n" "$*"; fail=1; }
warn() { printf "\033[1;33mWARN\033[0m %s\n" "$*"; }

# Must run on bash 3.2 (macOS default): no bash-4 builtins, and never
# expand an empty array under `set -u`.
# files of one language: all of them, or only those listed in $FILES
pick() {
  local dir=$1 ext=$2
  if [[ -n ${FILES:-} ]]; then
    for f in $FILES; do [[ $f == "$dir"/*."$ext" && -f $f ]] && echo "$f"; done
  else
    ls "$dir"/*."$ext"
  fi
}

check_len() {
  [[ $# == 0 ]] && return
  awk -v max="$MAX" '{ gsub(/\t/, "    "); if (length($0) > max) { print FILENAME ":" FNR ": " length($0) " cols"; err=1 } } END { exit err }' "$@" \
    || bad "lines longer than $MAX columns"
}

if [[ $what == all || $what == go ]]; then
  gofiles=(); while IFS= read -r f; do gofiles+=("$f"); done < <(pick snippets/go go)
  if (( ${#gofiles[@]} )); then
    say "go (${#gofiles[@]} files)"
    unformatted=$(gofmt -l "${gofiles[@]}")
    [[ -n $unformatted ]] && bad "gofmt: $unformatted"
    for f in "${gofiles[@]}"; do
      go vet "$f" >/dev/null 2>&1 || { bad "$f"; go vet "$f"; }
    done
    check_len "${gofiles[@]}"
  fi
fi

if [[ $what == all || $what == python ]]; then
  pyfiles=(); while IFS= read -r f; do pyfiles+=("$f"); done < <(pick snippets/python py)
  if (( ${#pyfiles[@]} )); then
    say "python (${#pyfiles[@]} files)"
    for f in "${pyfiles[@]}"; do
      python3 -I -m py_compile "$f" 2>/dev/null || { bad "$f"; python3 -I -m py_compile "$f"; }
    done
    find snippets/python -name __pycache__ -type d -exec rm -rf {} +
    check_len "${pyfiles[@]}"
  fi
fi

if [[ $what == all || $what == sql ]]; then
  say "sql (postgres in docker)"
  check_len snippets/sql/*.sql
  if ! docker info >/dev/null 2>&1; then
    if [[ -n ${SKIP_SQL_IF_NO_DOCKER:-} ]]; then
      warn "docker is not running: sql snippets were not executed"
    else
      bad "docker is not running: sql snippets were not executed"
    fi
  else
    lower=$(mktemp -d)
    trap 'rm -rf "$lower"' EXIT
    npx --no-install tsx scripts/gen-sql-lower.ts "$lower" || bad "could not generate lower-case sql"

    name="programtype-pg-check-$$"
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
    for f in snippets/sql/*.sql "$lower"/*.sql; do
      label=$f
      [[ $f == "$lower"/* ]] && label="$(basename "$f") (lower case)"
      psql -c "CREATE DATABASE t TEMPLATE fixture" >/dev/null
      if ! out=$(psql -d t <"$f" 2>&1 >/dev/null); then
        bad "$label"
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
