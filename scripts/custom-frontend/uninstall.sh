#!/bin/bash
# Removes everything install.sh added. First choose View → Restore Bundled Frontend in the app,
# since this deletes the folder the app loads. The fork and apps/web/dist stay as they are.
for label in local.t3code.custom-frontend.update local.t3code.custom-frontend.service \
  local.t3code.custom-frontend.github; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
rm -rf "$HOME/Library/Application Support/T3 Code Custom Frontend"
rm -f "$HOME/.local/bin/t3-frontend"
echo "Uninstalled."
