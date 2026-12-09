#!/bin/bash
# Removes the launchd agents from install.sh. The build folder and the fork stay as they are;
# use View → Restore Bundled Frontend in the app to stop using them.
for label in local.t3code.custom-frontend.update local.t3code.custom-frontend.github; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
rm -rf "$HOME/Library/Application Support/T3 Code Custom Frontend"
echo "Uninstalled."
