#!/bin/zsh
# Pulls a snapshot of the Backlog database from Fly.io into ../backup/.
# launchd runs this hourly; it does nothing unless the last successful pull is
# at least MIN_AGE_DAYS old. Run with --force to pull right away.
set -euo pipefail

DIR="${0:A:h}"
DEST="${DIR:h}/backup"
STAMP="$DEST/.last-sync"
MIN_AGE_DAYS=2
KEEP=10

source "$DIR/sync.env"   # BACKLOG_URL, BACKUP_TOKEN
mkdir -p "$DEST"

if [[ "${1:-}" != "--force" && -f "$STAMP" ]]; then
  age=$(( $(date +%s) - $(stat -f %m "$STAMP") ))
  (( age < MIN_AGE_DAYS * 86400 )) && exit 0
fi

tmp=$(mktemp "$DEST/.download.XXXXXX")
trap 'rm -f "$tmp"' EXIT

# The token goes through stdin so it never shows up in the process list.
curl --fail --silent --show-error --max-time 120 --retry 3 --retry-delay 10 \
  --config - --output "$tmp" "$BACKLOG_URL/api/backup" <<EOF
header = "Authorization: Bearer $BACKUP_TOKEN"
EOF

[[ "$(sqlite3 "$tmp" 'PRAGMA integrity_check;')" == "ok" ]] || { echo "downloaded file failed integrity check" >&2; exit 1; }

cp "$tmp" "$DEST/backlog-$(date +%Y-%m-%d).db"
mv "$tmp" "$DEST/backlog.db"
touch "$STAMP"

# Keep the newest $KEEP dated snapshots.
for old in $(ls -1t "$DEST"/backlog-*.db | tail -n +$((KEEP + 1))); do rm -f -- "$old"; done

echo "$(date '+%Y-%m-%d %H:%M') synced to $DEST/backlog.db"
