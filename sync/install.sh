#!/bin/zsh
# Installs (or with --uninstall removes) the launchd agent that runs sync.sh
# at login and once an hour while this Mac is awake.
set -euo pipefail

DIR="${0:A:h}"
LABEL="com.backlog.sync"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/backlog-sync.log"

launchctl bootout "gui/$UID/$LABEL" 2>/dev/null || true
if [[ "${1:-}" == "--uninstall" ]]; then
  rm -f "$PLIST"
  echo "Removed $LABEL"
  exit 0
fi

[[ -f "$DIR/sync.env" ]] || { echo "Create $DIR/sync.env first (see sync.env.example)" >&2; exit 1; }
chmod 600 "$DIR/sync.env"
chmod +x "$DIR/sync.sh"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$DIR/sync.sh</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>3600</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF

launchctl bootstrap "gui/$UID" "$PLIST"
echo "Installed $LABEL. Log: $LOG"
