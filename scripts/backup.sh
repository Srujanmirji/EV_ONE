#!/usr/bin/env bash
# Dump one database and record what a restore must reproduce.
# Usage: backup.sh <output-dir>
# Connection comes from the libpq variables (PGHOST, PGPORT, PGUSER, PGPASSWORD,
# PGDATABASE, PGSSLMODE), so no password appears on a command line.
# PG_BIN selects client tools at least as new as the server.
set -euo pipefail
umask 077 # dumps hold personal data

[ $# -eq 1 ] || { echo "usage: $0 <output-dir>" >&2; exit 2; }
: "${PGDATABASE:?set PGDATABASE}"
[ -z "${PG_BIN:-}" ] || PATH="$PG_BIN:$PATH"

here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1"
out=$(cd "$1" && pwd)
export DUMP="$out/$PGDATABASE-$(date -u +%Y%m%dT%H%M%SZ).dump"
[ ! -e "$DUMP" ] || { echo "$DUMP already exists" >&2; exit 1; }

# A failed run must not leave a dump behind that looks like a backup.
done=
trap 'rm -f "$DUMP.ok"; [ -n "$done" ] || rm -f "$DUMP" "$DUMP.manifest" "$DUMP.sha256"' EXIT

# One exported snapshot, so the manifest matches the dump while writes continue.
psql -XAtq -v ON_ERROR_STOP=1 <<SQL
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT pg_export_snapshot() AS snap \gset
\setenv SNAP :snap
\! pg_dump --snapshot="\$SNAP" -Fc --no-owner --no-privileges -f "\$DUMP" && touch "\$DUMP.ok"
\o '$DUMP.manifest'
\i '$here/db-manifest.sql'
COMMIT;
SQL
# psql ignores the exit status of \!, hence the marker.
[ -e "$DUMP.ok" ] || { echo "pg_dump failed" >&2; exit 1; }
(cd "$out" && shasum -a 256 "$(basename "$DUMP")" >"$(basename "$DUMP").sha256")
done=1
echo "$DUMP"
