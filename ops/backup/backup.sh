#!/usr/bin/env bash
# Nightly database backup: dump -> check -> test restore -> encrypt -> upload.
# Run by .github/workflows/backup.yml every night. Can also run by hand.
#
# Needs: pg_dump/pg_restore/psql (same major version as the server or newer),
#        gpg, rclone with a remote configured (see docs/RUNBOOK.md).
#
# Environment:
#   DATABASE_URL        database to back up (Neon: use the direct, non-pooled URL)
#   BACKUP_PASSPHRASE   encrypts the file; without it the backup cannot be opened
#   BACKUP_REMOTE       rclone destination, default gdrive:FusionFitnessBackups
#   BACKUP_KEEP_DAYS    daily backups kept, default 30 (monthly ones are kept forever)
#   RESTORE_TEST_URL    optional: an EMPTY scratch database; the dump is restored
#                       there and compared with the source, so we know it works
#
# The repository is public and so are its workflow logs: this script never
# prints connection strings, row counts or any member data.
set -o errexit -o nounset -o pipefail

: "${DATABASE_URL:?DATABASE_URL is not set}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is not set}"
REMOTE="${BACKUP_REMOTE:-gdrive:FusionFitnessBackups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-30}"
RESTORE_TEST_URL="${RESTORE_TEST_URL:-}"

# Tables that must be in every backup. Missing one means something is badly wrong.
CRITICAL_TABLES="members_member subscriptions_subscription payments_payment checkins_checkin sales_dailysale audit_auditlog accounts_user"

log() { echo "[backup $(date -u +%H:%M:%S)] $*"; }
fail() { echo "[backup] FAILED: $*" >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT   # the unencrypted dump never outlives the script

STAMP="$(TZ=Africa/Douala date +%Y-%m-%d_%H%M)"
NAME="fusion-fitness_${STAMP}.dump"
DUMP="$WORK/$NAME"

log "1/5 Dumping the database"
pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$DUMP"
[ -s "$DUMP" ] || fail "the dump is empty"

log "2/5 Checking the dump contains every critical table"
pg_restore --list "$DUMP" > "$WORK/contents.txt" || fail "the dump cannot be read"
for table in $CRITICAL_TABLES; do
  grep -q "TABLE DATA public $table " "$WORK/contents.txt" || fail "table $table is missing"
done

if [ -n "$RESTORE_TEST_URL" ]; then
  log "3/5 Restoring into a scratch database and comparing row counts"
  pg_restore --no-owner --no-privileges --exit-on-error --dbname="$RESTORE_TEST_URL" "$DUMP" \
    || fail "test restore failed"
  for table in $CRITICAL_TABLES; do
    source_rows="$(psql "$DATABASE_URL" -tAc "SELECT count(*) FROM $table")"
    restored_rows="$(psql "$RESTORE_TEST_URL" -tAc "SELECT count(*) FROM $table")"
    # Rows written during the dump are not in it, so the source may have more, never fewer.
    [ "$restored_rows" -le "$source_rows" ] || fail "$table: restored copy has extra rows"
    [ "$restored_rows" -ge $(( source_rows * 99 / 100 )) ] || fail "$table: restored copy is missing rows"
  done
else
  log "3/5 Skipping test restore (RESTORE_TEST_URL not set)"
fi

log "4/5 Encrypting (AES-256)"
gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
    --symmetric --cipher-algo AES256 --output "$DUMP.gpg" "$DUMP" 3<<<"$BACKUP_PASSPHRASE"
rm -f "$DUMP"

log "5/5 Uploading"
rclone copyto "$DUMP.gpg" "$REMOTE/daily/$NAME.gpg"
# Check the file really arrived with the right size.
uploaded_size="$(rclone lsf --format s "$REMOTE/daily/$NAME.gpg")"
[ "$uploaded_size" = "$(stat -c %s "$DUMP.gpg")" ] || fail "uploaded file size does not match"

# The first backup of each month is also kept forever.
if [ "$(TZ=Africa/Douala date +%d)" = "01" ]; then
  rclone copyto "$DUMP.gpg" "$REMOTE/monthly/$NAME.gpg"
  log "Also saved as this month's monthly backup"
fi

# Delete daily backups older than KEEP_DAYS (never the monthly folder).
rclone delete --min-age "${KEEP_DAYS}d" "$REMOTE/daily"

log "Done: $NAME.gpg"
