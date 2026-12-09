#!/bin/bash
# Installs two launchd agents for this fork's build-folder custom frontend:
#   local.t3code.custom-frontend.update  rebuilds the fork when the app updates (update.sh)
#   local.t3code.custom-frontend.github  serves the sidebar's GitHub calendar on 127.0.0.1:5734
# Rerun after changing update.sh. Remove both with uninstall.sh.
#
# Environment overrides: T3CODE_APP (default: the Nightly app), T3CODE_BRANCH (default: current
# branch), T3CODE_NODE_VERSION (default: .nvmrc / 26.14.0).
set -euo pipefail

REPO=$(cd "$(dirname "$0")/../.." && pwd)
APP=${T3CODE_APP:-"/Applications/T3 Code (Nightly).app"}
BRANCH=${T3CODE_BRANCH:-$(git -C "$REPO" symbolic-ref --short HEAD)}
NODE_VERSION=${T3CODE_NODE_VERSION:-$(cat "$REPO/.nvmrc" 2>/dev/null || echo 26.14.0)}
NODE_VERSION=${NODE_VERSION#v}
NODE_BIN="$HOME/.nvm/versions/node/v$NODE_VERSION/bin/node"
STATE="$HOME/Library/Application Support/T3 Code Custom Frontend"
AGENTS="$HOME/Library/LaunchAgents"
LOGS="$HOME/Library/Logs"
UPDATE_LABEL=local.t3code.custom-frontend.update
GITHUB_LABEL=local.t3code.custom-frontend.github
LOGIN=$(sed -n 's/^T3CODE_GITHUB_LOGIN=//p' "$REPO/.env" 2>/dev/null | tail -1)

[ -d "$APP" ] || { echo "No app at $APP (set T3CODE_APP)"; exit 1; }
[ -x "$NODE_BIN" ] || { echo "Missing $NODE_BIN (run: nvm install $NODE_VERSION)"; exit 1; }

mkdir -p "$STATE/github/scripts" "$STATE/github/vite" "$AGENTS" "$LOGS"
cat >"$STATE/config" <<EOF
REPO=$(printf %q "$REPO")
APP=$(printf %q "$APP")
BRANCH=$(printf %q "$BRANCH")
NODE_VERSION=$(printf %q "$NODE_VERSION")
GITHUB_LABEL=$GITHUB_LABEL
EOF
install -m 755 "$REPO/scripts/custom-frontend/update.sh" "$STATE/update.sh"
cp "$REPO/apps/web/scripts/github-contributions-server.ts" "$STATE/github/scripts/"
cp "$REPO/apps/web/vite/githubContributionsData.ts" "$STATE/github/vite/"
# The release tag the fork is based on, so the next rebase moves only the fork's own commits.
[ -f "$STATE/base-tag" ] ||
  git -C "$REPO" describe --tags --abbrev=0 --match 'v*' >"$STATE/base-tag"

# A tiny helper app runs update.sh, so macOS asks once for Documents access for this app alone
# instead of for every bash script launchd runs.
UPDATER_APP="$STATE/T3 Code Frontend Updater.app"
rm -rf "$UPDATER_APP"
osacompile -o "$UPDATER_APP" \
  -e "do shell script \"/bin/bash \" & quoted form of \"$STATE/update.sh\""
defaults write "$UPDATER_APP/Contents/Info" LSBackgroundOnly -bool true
defaults write "$UPDATER_APP/Contents/Info" CFBundleIdentifier local.t3code.custom-frontend.updater
defaults write "$UPDATER_APP/Contents/Info" NSDocumentsFolderUsageDescription \
  "Rebuilds your T3 Code fork when the app updates."
plutil -convert xml1 "$UPDATER_APP/Contents/Info.plist"
codesign --force --sign - "$UPDATER_APP"

xml() { sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g' <<<"$1"; }

cat >"$AGENTS/$UPDATE_LABEL.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$UPDATE_LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$(xml "$UPDATER_APP/Contents/MacOS/applet")</string></array>
  <key>WatchPaths</key>
  <array><string>$(xml "$APP/Contents/Info.plist")</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>600</integer>
  <key>ProcessType</key><string>Background</string>
  <key>LowPriorityIO</key><true/>
  <key>Nice</key><integer>10</integer>
</dict>
</plist>
EOF

cat >"$AGENTS/$GITHUB_LABEL.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$GITHUB_LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$(xml "$NODE_BIN")</string>
    <string>$(xml "$STATE/github/scripts/github-contributions-server.ts")</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>T3CODE_GITHUB_LOGIN</key><string>$(xml "$LOGIN")</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$(xml "$LOGS/t3code-github-contributions.log")</string>
  <key>StandardErrorPath</key><string>$(xml "$LOGS/t3code-github-contributions.log")</string>
</dict>
</plist>
EOF

for label in "$GITHUB_LABEL" "$UPDATE_LABEL"; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$AGENTS/$label.plist"
done

echo "Installed. Build folder: $REPO/apps/web/dist"
echo "Update log: $LOGS/t3code-custom-frontend.log"
