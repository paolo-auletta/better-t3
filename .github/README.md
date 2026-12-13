<h1 align="center">Paolo's Frontend</h1>

<p align="center">
  An unofficial custom frontend for the T3 Code desktop app on macOS.<br />
  Small, careful upgrades to the window you already use, with one shortcut back to the standard one.
</p>

<p align="center">
  <a href="#install"><strong>Install</strong></a> ·
  <a href="#whats-different">What's different</a> ·
  <a href="./docs/custom-frontend/agent-install.md">Agent playbook</a> ·
  <a href="#switch-back-or-uninstall">Switch back</a>
</p>

> [!IMPORTANT]
> **Unofficial.** This is a personal fork based on the
> [T3 Code](https://github.com/pingdotgg/t3code) source code. It is not affiliated with,
> endorsed by or maintained by T3 Tools, Inc. Report problems here, not to the T3 Code team.
> A custom frontend runs with your desktop permissions: install it only if you trust this code.

## What it is

T3 Code's desktop app can load its interface from a folder on your Mac
(**View → Use Custom Frontend…**). This fork is such an interface: the same app, server, threads
and agents, with the features below added. It builds against the exact T3 Code version you have
installed and rebuilds itself when the app updates. **⌃⌥⌘F** toggles between it and the standard
frontend at any moment.

## What's different

**Sidebar**

- **Attention badge.** With the sidebar collapsed, its toggle counts the threads that finished or
  are waiting for you. It pops only when a new thread joins the count.
- **Thread groups that feel physical.** Grouped threads keep the card layout. Groups unfold from
  under their heading and fold back into it, instantly, like shelf drawers. The group's count
  turns into its menu when you hover the heading.
- **GitHub contribution calendar** at the bottom of the sidebar, in your theme's colors. It reads
  your activity through the GitHub CLI and can be turned off in Settings → Appearance.

**Chat**

- **Comment on a region of a preview.** Press **⌥⌘C** on a PDF, image or HTML preview, drag
  over the part you mean and write a note. The crop is attached to your message as an image. The
  shortcut can be changed in Settings → Keybindings.
- **Drag a thread into the chat.** Drop a sidebar thread anywhere on the conversation to attach it
  as context.
- **Ask in the main thread from a side chat.** Select text in a side chat and choose
  **Ask in main thread**: it's quoted in the main thread's composer, ready for your question.
- **Thread details badge.** The details toggle counts side chats and subagents that need you or
  that finished while you weren't looking.
- **Citation comments stay put.** A comment on cited text docks at its chip when the text scrolls
  away, instead of disappearing while you type.

**Voice**

- **No lost dictation.** Cancelling a recording longer than 10 seconds asks first.

## Install

You need a Mac with **T3 Code (Nightly)**, updated to the latest version.

### The easy way: ask your agent

Paste this into Claude Code, Codex or a T3 Code thread:

```text
Install Paolo's custom T3 Code frontend on this Mac. Follow
https://github.com/paolo-auletta/paolo-frontend/blob/my-frontend/docs/custom-frontend/agent-install.md
step by step, run its checks, and tell me when it's my turn to click something.
```

### By hand

1. Install the prerequisites, if you don't have them yet:

   ```bash
   xcode-select --install                                   # Command Line Tools
   curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash   # nvm
   curl -fsSL https://vite.plus | bash                      # Vite+
   brew install gh && gh auth login                         # optional: sidebar calendar
   ```

   Open a new terminal afterwards so nvm and Vite+ are on your `PATH`.

2. Clone the fork and run the setup script. It checks everything above, installs Node 26.14.0,
   builds the frontend for your app's version and sets up automatic updates. The first build
   takes a few minutes.

   ```bash
   mkdir -p ~/Developer
   git clone --branch my-frontend https://github.com/paolo-auletta/paolo-frontend.git ~/Developer/t3code-custom
   ~/Developer/t3code-custom/scripts/custom-frontend/setup.sh
   ```

   Keep the clone outside `~/Documents`, `~/Desktop` and `~/Downloads`, or macOS will ask you to
   let the background updater in.

3. In T3 Code, choose **View → Use Custom Frontend…**, paste the folder the script printed,
   `~/Library/Application Support/T3 Code Custom Frontend/frontend`, and choose **Trust and Use**.
   The window reloads into the custom frontend. Your threads and running agents carry on.

## Staying up to date

- **When T3 Code updates**, a background job merges the new release into your clone and
  rebuilds. You get a notification when it's done. If something fails, the previous build stays
  installed, and the notification says what to do.
- **To get new features from this fork:**

  ```bash
  git -C ~/Developer/t3code-custom pull --no-rebase origin my-frontend
  "$HOME/Library/Application Support/T3 Code Custom Frontend/update.sh" --force
  ```

## Switch back or uninstall

- **⌃⌥⌘F** in the app, or `~/.local/bin/t3-frontend`, toggles between this frontend and the
  standard one. `t3-frontend status` shows which one is active.
- **View → Restore Bundled Frontend** always returns to the app's own frontend, even if the page
  is blank or stuck.
- **To remove everything:** choose **View → Restore Bundled Frontend**, then run
  `~/Developer/t3code-custom/scripts/custom-frontend/uninstall.sh` and delete the clone.

More detail and a troubleshooting table are in the
[agent playbook](./docs/custom-frontend/agent-install.md).

## License

The source code is MIT licensed, like the upstream project: see [LICENSE](./LICENSE). The
license does not cover the T3 Code name, logos or branding, which belong to T3 Tools, Inc.
See [TRADEMARK.md](./TRADEMARK.md).
