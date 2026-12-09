#!/bin/bash
# Keeps this fork's build-folder custom frontend in step with the installed T3 Code app.
#
# install.sh copies this file outside the repo and runs it from launchd whenever the app's
# Info.plist changes, at login and every 10 minutes. It is cheap when nothing changed.
# When the app version or the fork's HEAD changed, it follows "Keep your fork up to date" in
# docs/user/custom-frontends.md: rebase onto the release tag, install, typecheck, build. The
# new build replaces apps/web/dist in one move, so the window reloads once, onto the new build.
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

lock="$STATE/update.lock"
if ! mkdir "$lock" 2>/dev/null; then
  if kill -0 "$(cat "$lock/pid" 2>/dev/null)" 2>/dev/null; then exit 0; fi
  rm -rf "$lock"
  mkdir "$lock" || exit 0
fi
echo $$ >"$lock/pid"
trap 'rm -rf "$lock"' EXIT

version=$(defaults read "$APP/Contents/Info" CFBundleShortVersionString 2>/dev/null) || {
  log "No app at $APP"
  exit 0
}
tag="v$version"
dist="$REPO/apps/web/dist"
head=$(git -C "$REPO" rev-parse HEAD 2>/dev/null) || {
  log "Can't read $REPO (allow T3 Code Frontend Updater in System Settings → Privacy & Security → Files & Folders)"
  exit 1
}
want="$tag $head"

# The standard copy follows the app even when the fork can't, so ⌃⌥⌘F always reaches a
# frontend that matches the installed version.
NODE_BIN="$HOME/.nvm/versions/node/v$NODE_VERSION/bin/node"
SWITCH="$STATE/service/apps/web/scripts/custom-frontend/frontendSwitch.ts"
"$NODE_BIN" "$SWITCH" refresh-standard | grep -q Refreshed && log "Refreshed the standard frontend to $version"

if [ "$FORCE" = 0 ]; then
  [ "$(cat "$STATE/built" 2>/dev/null)" = "$want" ] && [ -f "$dist/index.html" ] && exit 0
  # Retry a failure only once something changes, so one conflict means one notification.
  [ "$(cat "$STATE/failed" 2>/dev/null)" = "$want" ] && exit 0
fi

fail() {
  log "FAILED: $1. $2"
  echo "$tag $(git -C "$REPO" rev-parse HEAD)" >"$STATE/failed"
  notify "$1" "$2"
  exit 1
}

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export NVM_DIR="$HOME/.nvm"
# shellcheck source=/dev/null
. "$NVM_DIR/nvm.sh" && nvm use "$NODE_VERSION" >/dev/null || fail "Node $NODE_VERSION missing" "Run: nvm install $NODE_VERSION"
# shellcheck source=/dev/null
. "$HOME/.config/vite-plus/env" || fail "Vite+ missing" "See docs/operations/00_development.md"

cd "$REPO" || exit 1
log "Updating to $tag (HEAD $head)"

[ "$(git symbolic-ref --short HEAD 2>/dev/null)" = "$BRANCH" ] ||
  fail "Fork isn't on $BRANCH" "Check out $BRANCH in $REPO, then run update.sh --force"
[ -z "$(git status --porcelain)" ] ||
  fail "Uncommitted changes in your fork" "Commit them in $REPO; the next check rebuilds"

base=$(cat "$STATE/base-tag" 2>/dev/null)
if [ "$base" != "$tag" ]; then
  git fetch upstream --tags --quiet || fail "Couldn't fetch upstream" "Check your network"
  git rev-parse -q --verify "refs/tags/$tag" >/dev/null ||
    fail "No release tag $tag yet" "It may be a preview build. Run update.sh --force later"
  if [ -n "$base" ] && git rev-parse -q --verify "refs/tags/$base" >/dev/null; then
    git rebase --onto "$tag" "$base"
  else
    git rebase "$tag"
  fi || {
    git rebase --abort
    fail "Your changes conflict with $tag" "Ask an agent: update my T3 Code fork to $version (docs/user/custom-frontends.md)"
  }
  echo "$tag" >"$STATE/base-tag"
  log "Rebased onto $tag"
fi

vp i || fail "Install failed" "Run vp i in $REPO"
vp run typecheck >"$STATE/typecheck.log" 2>&1 ||
  fail "Typecheck failed after updating to $tag" "Ask an agent to fix it. Details: $STATE/typecheck.log"

staging="$STATE/dist-next"
rm -rf "$staging"
(cd apps/web && vp build --outDir "$staging" --emptyOutDir) && [ -f "$staging/index.html" ] ||
  fail "Build failed" "Run vp build in $REPO/apps/web to see why"

# One rename per side, so the desktop app sees the old build until the new one is complete.
rm -rf "$STATE/dist-prev"
[ -d "$dist" ] && mv "$dist" "$STATE/dist-prev"
mv "$staging" "$dist"
rm -rf "$STATE/dist-prev"

# The service runs from a copy outside ~/Documents, so launchd needs no folder access.
mkdir -p "$STATE/service/apps/web/scripts/custom-frontend" "$STATE/service/apps/web/vite"
cp apps/web/scripts/custom-frontend/service.ts apps/web/scripts/custom-frontend/frontendSwitch.ts \
  "$STATE/service/apps/web/scripts/custom-frontend/"
cp apps/web/vite/githubContributionsData.ts "$STATE/service/apps/web/vite/"
launchctl kickstart -k "gui/$(id -u)/$SERVICE_LABEL" 2>/dev/null

# The app loads a copy too, so switching to the standard frontend never touches this repo.
"$NODE_BIN" "$SWITCH" install-custom "$dist" || fail "Couldn't install the build" "See $LOG"

echo "$tag $(git rev-parse HEAD)" >"$STATE/built"
rm -f "$STATE/failed"
log "Built $tag"
[ "$base" != "$tag" ] && notify "Updated to $version" "Your custom frontend now matches the app"
exit 0
