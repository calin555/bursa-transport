#!/usr/bin/env bash
# Rulează toate migrațiile + seed-ul demo + testele SQL pe un PostgreSQL local temporar (imitație minimă Supabase).
# Cere PostgreSQL 16+ cu pg_cron. Calea binarelor: $PGBIN, altfel cea mai nouă versiune din /usr/lib/postgresql.
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)};
[ -x "$PGBIN/initdb" ] || { echo "Nu găsesc PostgreSQL (initdb). Setează PGBIN=/cale/spre/postgresql/bin"; exit 1; }
PORT=${PGPORT_TEST:-55432}; DIR=$(mktemp -d /tmp/bursa-pg.XXXX)
$PGBIN/initdb -D "$DIR/data" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
$PGBIN/pg_ctl -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses='' -c max_connections=300 -c shared_preload_libraries=pg_cron -c cron.database_name=postgres" -l "$DIR/log" start >/dev/null
trap '$PGBIN/pg_ctl -D "$DIR/data" stop -m fast >/dev/null; rm -rf "$DIR"' EXIT
sleep 1
P="psql -h $DIR -p $PORT -U postgres -q -v ON_ERROR_STOP=1"
$P -f tests/supabase-stub.sql >/dev/null 2>&1
for f in migrations/*.sql; do $P -f "$f" >/dev/null 2>"$DIR/err" || { cat "$DIR/err"; echo "FAIL migration $f"; exit 1; }; done
$P -f seed-demo.sql >/dev/null 2>"$DIR/err" || { cat "$DIR/err"; echo "FAIL seed"; exit 1; }
fails=0
for t in tests/sql/*.sql; do
  out=$($P -f "$t" 2>&1) && echo "PASS $(basename "$t") ($(grep -c 'NOTICE:  ok' <<<"$out") verificări)" || { echo "FAIL $(basename "$t")"; echo "$out" | grep -v "NOTICE:  ok" | tail -${TAILN:-6} || true; fails=$((fails+1)); }
done
if [ "${KEEP_DB:-}" = "1" ]; then echo "DB: host=$DIR port=$PORT"; trap - EXIT; fi
if [ -n "${AFTER:-}" ]; then PGHOST=$DIR PGPORT=$PORT bash -c "$AFTER" || fails=$((fails+1)); fi
exit $fails
