# EV-075: database backup and restore runbook

Status: prepared and drilled locally (last drill 2026-12-25, [evidence 85](85_batch3_docs_content_evidence.md)). **No staging backup has been taken or restored**, so EV-075 stays open.

## What this covers

- The PostgreSQL database, as a `pg_dump` custom-format file.
- Not the photo bucket. Object storage needs its own versioning or copy, and a restored database can point at photos that no longer exist.
- Not database roles or grants (`--no-owner --no-privileges`). The migrations create none; anything granted by hand must be recreated, and the verify step cannot see that it is missing.
- Not secrets. Keep `AUTH`, SMTP, storage and database credentials in the secret manager; the dump does not contain them.

## Requirements

- Client tools at least as new as the server (`pg_dump`, `pg_restore`, `psql`, `createdb`, `dropdb`). Set `PG_BIN` to their folder when the default is older.
- The server being restored onto must offer PostGIS, because the dump creates the extension.
- Set the connection with `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGSSLMODE`. Do not paste a password into a command line.

## Back up

```sh
PGDATABASE=<database> scripts/backup.sh <directory outside the repository>
```

It writes `<name>.dump`, `.dump.sha256` and `.dump.manifest` (row count of every table, applied migrations, constraint, index and trigger counts), all from one snapshot, readable by the owner only. A run that fails removes its partial files, so a `.dump` with a `.sha256` beside it came from a run that finished. A killed machine or `kill -9` can still leave parts behind. The dump holds personal data and live session tokens: encrypt it before it leaves the machine and never commit or attach it.

## Restore and verify

```sh
PGHOST=<restore server> scripts/restore-verify.sh <name>.dump
```

It checks the checksum, restores into a **new** scratch database (it fails if the name exists), compares the manifest, then drops the scratch database. `RESTORE_DB` names it; `KEEP_RESTORE=1` keeps it. Restoring needs the `.manifest` and `.sha256` files beside the dump. Success prints `VERIFIED <n> tables in <s>s`; anything else is a failed backup.

## CI drill (added, not yet run)

The `verify` job in `.github/workflows/ci.yml` installs PostgreSQL 17 client tools, backs up the seeded CI database with `scripts/backup.sh`, verifies it with `scripts/restore-verify.sh`, then adds a line to the manifest and requires `VERIFY FAILED: restored data differs`. It has not run: this change is not pushed. It restores onto a server with PostGIS, which the 2026-12-25 drill did not, and it does not replace the staging drill.

On 2026-12-28 the same verify commands were run on Windows with PostgreSQL 17 and no PostGIS: `VERIFIED 50 tables`, and the changed manifest failed with that message. `backup.sh` itself does not run on Windows (psql's `\!` uses `cmd.exe` there; a failed run can leave an empty file named `$DUMP` in the current folder), so that dump came from a temporary copy with the one line rewritten. Run these scripts from Linux or macOS.

## Staging drill (open)

1. Staging exists (EV-074).
2. Take a backup of the staging database with `scripts/backup.sh`.
3. Restore onto a separate non-production server with PostGIS with `KEEP_RESTORE=1`.
4. Point a staging-like API at the restored database and check `/api/v1/health/ready`, sign-in and one listing page.
5. Record date, dump size, restore time, the `VERIFIED` line and who ran it in a new evidence note. Then drop the scratch database.

## Real recovery

Restore into a new database and keep it:

```sh
PGHOST=<restore server> RESTORE_DB=<new name> KEEP_RESTORE=1 scripts/restore-verify.sh <name>.dump
```

Without `KEEP_RESTORE=1` the restored database is dropped. After `VERIFIED`, repoint the API and worker at it. Restored sessions are as of the backup, so delete the session rows if the dump may have leaked. Do not restore over the damaged database; keep it for investigation. Writes made after the dump are lost.

## Owner decisions still needed

- How often to back up and how long to keep copies (this sets how much data can be lost).
- Where encrypted copies live, and who can read them.
- Whether to rely on the hosting provider's managed backups as well. What the chosen plan provides has not been checked.
- Scheduling and alerting on a missed backup: nothing runs these scripts automatically.
