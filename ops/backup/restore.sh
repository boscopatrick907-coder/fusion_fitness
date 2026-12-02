#!/usr/bin/env bash
# Restore an encrypted backup into an EMPTY database. See docs/RUNBOOK.md first.
#
#   TARGET_DATABASE_URL=postgres://...  BACKUP_PASSPHRASE=...  ./restore.sh <backup>
#
# <backup> is a local .dump.gpg file, or a path on the backup remote such as
#   gdrive:FusionFitnessBackups/daily/fusion-fitness_2026-12-02_0217.dump.gpg
#
# It refuses to restore into a database that already has tables, so it can
# never overwrite live data by mistake. Restore into a new Neon branch or
# database, check it, then point the app at it.
set -o errexit -o nounset -o pipefail

BACKUP="${1:?Usage: restore.sh <backup file or rclone path>}"
: "${TARGET_DATABASE_URL:?TARGET_DATABASE_URL is not set}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is not set}"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

existing="$(psql "$TARGET_DATABASE_URL" -tAc \
  "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")"
if [ "$existing" != "0" ]; then
  echo "Refusing: the target database already has $existing tables. Use an empty database." >&2
  exit 1
fi

if [ -f "$BACKUP" ]; then
  cp "$BACKUP" "$WORK/backup.gpg"
else
  echo "Downloading $BACKUP"
  rclone copyto "$BACKUP" "$WORK/backup.gpg"
fi

echo "Decrypting"
gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
    --decrypt --output "$WORK/backup.dump" "$WORK/backup.gpg" 3<<<"$BACKUP_PASSPHRASE"

echo "Restoring"
pg_restore --no-owner --no-privileges --exit-on-error --dbname="$TARGET_DATABASE_URL" "$WORK/backup.dump"

echo "Restored. Latest payment in the backup:"
psql "$TARGET_DATABASE_URL" -tAc "SELECT max(created_at) FROM payments_payment"
