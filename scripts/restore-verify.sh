#!/usr/bin/env bash
# Restore a backup.sh dump into a new scratch database and compare it with the
# manifest. Usage: restore-verify.sh <dump>
# PGHOST etc. name the server to restore ON (with PostGIS available), never
# assume it is the source. RESTORE_DB must not exist; it is dropped afterwards
# unless KEEP_RESTORE=1.
set -euo pipefail

[ $# -eq 1 ] || { echo "usage: $0 <dump>" >&2; exit 2; }
[ -z "${PG_BIN:-}" ] || PATH="$PG_BIN:$PATH"
here=$(cd "$(dirname "$0")" && pwd)
dump="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
db=${RESTORE_DB:-evone_restore_$(date -u +%Y%m%d%H%M%S)}
started=$(date +%s)

(cd "$(dirname "$dump")" && shasum -a 256 -c "$(basename "$dump").sha256")
createdb "$db" # fails if it exists, so nothing is ever overwritten
restored=$(mktemp)
cleanup() {
  rm -f "$restored"
  [ "${KEEP_RESTORE:-0}" = 1 ] || dropdb "$db"
}
trap cleanup EXIT

# --clean --if-exists copes with dumps that do and do not recreate "public".
pg_restore --exit-on-error --clean --if-exists --no-owner --no-privileges \
  -d "$db" "$dump"
psql -XAtq -v ON_ERROR_STOP=1 -d "$db" -f "$here/db-manifest.sql" >"$restored"
diff "$dump.manifest" "$restored" || { echo "VERIFY FAILED: restored data differs" >&2; exit 1; }
if grep -q ' unfinished$' "$restored"; then
  echo "VERIFY FAILED: unfinished migration" >&2
  exit 1
fi
echo "VERIFIED $(grep -c '^rows ' "$restored") tables in $(($(date +%s) - started))s"
