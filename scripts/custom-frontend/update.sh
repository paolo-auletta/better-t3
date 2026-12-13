#!/bin/bash
# Keeps this fork's build-folder custom frontend in step with the installed T3 Code app.
#
# install.sh copies this file outside the repo and runs it from launchd whenever the app's
# Info.plist changes, at login and every 10 minutes. It is cheap when nothing changed.
# Only an installed version change or --force starts a build. A dirty checkout defers it.
# Preflight merges without touching the checkout. Preserve custom history and the last build.
# On any failure the previous build stays in place and a notification says what to do.
#
#   update.sh           update if needed
#   update.sh --force   rebuild even if nothing changed, and retry after a failure
set -uo pipefail

STATE="$HOME/Library/Application Support/T3 Code Custom Frontend"
# shellcheck source=/dev/null
. "$STATE/config" || exit 1 # REPO, APP, BRANCH, NODE_VERSION, SERVICE_LABEL

LOG="$HOME/Library/Logs/t3code-custom-frontend.log"
exec >>"$LOG" 2>&1
FORCE=$([ "${1:-}" = "--force" ] && echo 1 || echo 0)

log() { echo "[$(date '+%F %T')] $*"; }
notify() {
  osascript - "$1" "$2" >/dev/null 2>&1 <<'EOF' || true
on run argv
  display notification (item 2 of argv) with title "T3 Code custom frontend" subtitle (item 1 of argv)
end run
EOF
}

staging=
lock="$STATE/update.lock"
if ! mkdir "$lock" 2>/dev/null; then
  if kill -0 "$(cat "$lock/pid" 2>/dev/null)" 2>/dev/null; then exit 0; fi
  # A second process may still be writing its PID.
  [ -s "$lock/pid" ] || exit 0
  rm -rf "$lock"
  mkdir "$lock" || exit 0
fi
echo $$ >"$lock/pid"
trap '[ -z "${staging:-}" ] || rm -rf "$staging"; [ "$(cat "$lock/pid" 2>/dev/null)" != "$$" ] || rm -rf "$lock"' EXIT

version=$(defaults read "$APP/Contents/Info" CFBundleShortVersionString 2>/dev/null) || {
  log "No app at $APP"
  exit 0
}
tag="v$version"
installed="$STATE/frontend"
[ "$(cat "$STATE/mode" 2>/dev/null)" = standard ] && installed="$STATE/builds/custom"
if [ "$FORCE" = 0 ] && [ "$(cut -d' ' -f1 "$STATE/built" 2>/dev/null)" = "$tag" ] &&
  [ -f "$installed/index.html" ]; then exit 0; fi
head=$(git -C "$REPO" rev-parse HEAD 2>/dev/null) || {
  log "Can't read $REPO (allow T3 Code Frontend Updater in System Settings → Privacy & Security → Files & Folders)"
  exit "$FORCE"
}
want="$tag $head"

# The standard copy follows the app even when the fork can't, so ⌃⌥⌘F always reaches a
# frontend that matches the installed version.
NODE_BIN="$HOME/.nvm/versions/node/v$NODE_VERSION/bin/node"
SWITCH="$STATE/service/apps/web/scripts/custom-frontend/frontendSwitch.ts"
"$NODE_BIN" "$SWITCH" refresh-standard | grep -q Refreshed && log "Refreshed the standard frontend to $version"

fail() {
  log "FAILED: $1. $2"
  if [ "$FORCE" = 0 ] && [ "$(cat "$STATE/failed" 2>/dev/null)" = "$want $1" ]; then exit 0; fi
  echo "$want $1" >"$STATE/failed"
  notify "$1" "$2"
  # The launchd AppleScript displays an extra error dialog for nonzero exits.
  [ "$FORCE" = 0 ] && exit 0
  exit 1
}

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export NVM_DIR="$HOME/.nvm"
# shellcheck source=/dev/null
. "$NVM_DIR/nvm.sh" && nvm use "$NODE_VERSION" >/dev/null || fail "Node $NODE_VERSION missing" "Run: nvm install $NODE_VERSION"
# shellcheck source=/dev/null
. "$HOME/.config/vite-plus/env" || fail "Vite+ missing" "See docs/operations/00_development.md"

cd "$REPO" || fail "Cannot open fork" "Check $REPO"
log "Updating to $tag (HEAD $head)"

[ "$(git symbolic-ref --short HEAD 2>/dev/null)" = "$BRANCH" ] ||
  fail "Fork isn't on $BRANCH" "Check out $BRANCH in $REPO, then run update.sh --force"
clean() {
  [ "$(git symbolic-ref --short HEAD)" = "$BRANCH" ] &&
    [ "$(git rev-parse HEAD)" = "$head" ] &&
    changes=$(git status --porcelain) && [ -z "$changes" ] &&
    [ ! -e "$(git rev-parse --git-path MERGE_HEAD)" ]
}
clean || fail "Update deferred until the fork is clean" "Your edits are safe. The next check retries automatically."

base=$(cat "$STATE/base-tag" 2>/dev/null)
if ! git rev-parse -q --verify "refs/tags/$tag^{commit}" >/dev/null; then
  git fetch upstream tag "$tag" || fail "Couldn't fetch $tag" "Will retry automatically"
fi
if ! git merge-base --is-ancestor "$tag" HEAD; then
  if [ "$FORCE" = 0 ] && [ "$(cat "$STATE/conflict-thread" 2>/dev/null)" = "$want" ]; then exit 0; fi
  git update-ref "refs/heads/recovery/$tag-$head" "$head" || fail "Backup failed" "See $LOG"
  if ! git merge-tree --write-tree --name-only "$head" "$tag" >"$STATE/merge-report"; then
    if [ "$(cat "$STATE/conflict-thread" 2>/dev/null)" != "$want" ]; then
      if t3 thread start --title "Review T3 frontend conflicts for $version" "$HOME/.t3/scratch"         "Read-only review. My custom T3 frontend in $REPO at $head conflicts with installed $tag (previous base $base). Inspect $STATE/merge-report and compare both revisions. Explain what changed, recommend how to preserve my customizations and new features, and ask me before making changes. Do not edit, build or install anything yet."; then
        echo "$want" >"$STATE/conflict-thread"
      else
        fail "Couldn't start conflict review" "See $STATE/merge-report. Will retry."
      fi
    fi
    fail "Frontend conflict with $tag" "Review the new thread in T3 Code. Your previous build is still installed."
  fi
  tree=$(head -1 "$STATE/merge-report")
  merged=$(git commit-tree "$tree" -p "$head" -p "$tag" -m "Merge installed T3 Code $tag") ||
    fail "Merge failed" "See $LOG"
  clean && git merge --ff-only "$merged" || fail "Checkout changed" "Will retry automatically"
  head=$merged
  want="$tag $head"
fi

vp i --frozen-lockfile || fail "Install failed" "See $LOG"
node_modules/.bin/effect-tsgo tsrs -p apps/web/tsconfig.json --noEmit >"$STATE/typecheck.log" 2>&1 ||
  fail "Frontend typecheck failed" "See $STATE/typecheck.log"

staging=$(mktemp -d "$STATE/dist-next.XXXXXX") || fail "Staging failed" "See $LOG"
(cd apps/web && vp build --outDir "$staging" --emptyOutDir) && [ -f "$staging/index.html" ] ||
  fail "Build failed" "Run vp build in $REPO/apps/web to see why"


clean && [ "$(defaults read "$APP/Contents/Info" CFBundleShortVersionString)" = "$version" ] ||
  fail "Source or app changed during build" "Will retry automatically"

# The service runs from a copy outside ~/Documents, so launchd needs no folder access.
mkdir -p "$STATE/service/apps/web/scripts/custom-frontend" "$STATE/service/apps/web/vite"
cp apps/web/scripts/custom-frontend/service.ts apps/web/scripts/custom-frontend/frontendSwitch.ts \
  "$STATE/service/apps/web/scripts/custom-frontend/"
cp apps/web/vite/githubContributionsData.ts "$STATE/service/apps/web/vite/"
launchctl kickstart -k "gui/$(id -u)/$SERVICE_LABEL" 2>/dev/null

# The build moves straight into place: no copy stays in the repo, and none touches ~/Documents.
"$NODE_BIN" "$SWITCH" install-custom "$staging" --move || fail "Couldn't install the build" "See $LOG"

echo "$tag" >"$STATE/base-tag"
echo "$want" >"$STATE/built"
rm -f "$STATE/failed"
log "Built $tag"
[ "$base" != "$tag" ] && notify "Updated to $version" "Your custom frontend now matches the app"
exit 0
