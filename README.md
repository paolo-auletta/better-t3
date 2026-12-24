<h1 align="center">Better T3</h1>

<p align="center">A calmer interface for the T3 Code desktop app.</p>

<p align="center">
  <strong>Unofficial.</strong> This is a personal fork based on the
  <a href="https://github.com/pingdotgg/t3code">T3 Code source code</a>.<br />
  It is not made, supported, or endorsed by T3 Tools, Inc.
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/hero-dark.webp" />
    <img src="./.github/readme/better-t3/hero-light.webp" width="100%" alt="A finished answer in the chat, with two subagents listed in the pill above the message box, chats grouped by status on the left, and the branch, changes and usage limits in a card on the right" />
  </picture>
</p>

Better T3 changes how the app looks and reads. The app itself, its server, your chats, and your agents stay exactly as they are, and one menu item takes you back to the standard interface.

## What's different

### One answer at a time

An agent that waits for others used to leave a trail of half answers. Now you read the latest one. Everything it said before is one line above it, a click away.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/updates-dark.webp" />
  <img src="./.github/readme/better-t3/updates-light.webp" width="100%" alt="The earlier updates of an answer, opened: each is one line with its time, above the final answer" />
</picture>

### Subagents and side chats open beside you

Click a subagent or a side chat anywhere, and it opens next to the chat you are in. The pill above the message box says what the agent is doing or waiting for, and lists the commands and subagents behind it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/side-dark.webp" />
  <img src="./.github/readme/better-t3/side-light.webp" width="100%" alt="A chat on the left and one of its subagents open in the side panel on the right" />
</picture>

### Drag anything into your message

Drop a chat, subagent, pull request, issue, or file on the chat, and it becomes a reference the agent can follow. It works from the sidebar, the side panel, the pill, and the agent's own answers.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/references-dark.webp" />
  <img src="./.github/readme/better-t3/references-light.webp" width="100%" alt="A message that refers to a subagent, issue 12 and the file sync.ts" />
</picture>

### Quotes that stay out of the way

Quote part of an answer, add a note, and send. The quote looks the same in the chat as it did while you typed it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/quotes-dark.webp" />
  <img src="./.github/readme/better-t3/quotes-light.webp" width="100%" alt="A sent message with two quotes, each followed by a short note" />
</picture>

### Limits you can read at a glance

Each bar shows what you have left and when it resets. The small mark shows where you would be at an even pace.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/usage-dark.webp" />
  <img src="./.github/readme/better-t3/usage-light.webp" width="100%" alt="The usage page, with session and weekly limit bars for Claude and Codex" />
</picture>

### And the small things

- **A new default look.** The Horizon theme, light and dark, plain or with a planet behind the chat, set in Geist Mono. You can still pick any theme and font.
- **A sidebar sorted by what matters.** Chats that need you come first, then the ones at work, then the rest.
- **Three colors for references.** One each for files, conversations, and tools.
- **One set of marks.** Small dot marks show what the agent did. They light up while it works and settle when it is done.
- **Your GitHub year.** Your contribution calendar sits at the bottom of the sidebar. You can turn it off.

Everything else comes from T3 Code: Claude Code, Codex, and other agents in one place, on your own subscriptions, with Git built in. The [docs](./docs/README.md) cover it.

## Install

You need a Mac with [T3 Code (Nightly)](https://t3.codes/download).

The easiest way is to ask an agent. Paste this into a chat:

```text
Install Better T3 by following
https://github.com/paolo-auletta/better-t3/blob/my-frontend/docs/custom-frontend/agent-install.md
```

To do it yourself:

```bash
mkdir -p ~/Developer
git clone --branch my-frontend https://github.com/paolo-auletta/better-t3.git ~/Developer/better-t3
~/Developer/better-t3/scripts/custom-frontend/setup.sh
```

Then choose **View → Use Custom Frontend…** in T3 Code and pick the folder the script prints. The [install guide](./docs/custom-frontend/agent-install.md) lists what the script needs and how to fix common problems.

| To                           | Do this                                |
| ---------------------------- | -------------------------------------- |
| Switch between the two looks | Press **⇧⌘F**                          |
| Go back to the standard one  | **View → Restore Bundled Frontend**    |
| Remove Better T3             | `scripts/custom-frontend/uninstall.sh` |

When T3 Code updates, Better T3 merges the new version and rebuilds itself. If that fails, the last working build stays in place.

## Contributing

If something looks wrong, press **⇧⌘F** first. If the standard interface has the same problem, read T3 Code's [CONTRIBUTING.md](./CONTRIBUTING.md) and report it [there](https://github.com/pingdotgg/t3code). If only this one has it, don't report it to them.

The [development runbook](./docs/operations/00_development.md#first-checkout) explains how to build from source.

## License and trademarks

The source code is licensed under the [MIT License](./LICENSE).

T3 Code, T3 Connect, T3 Tools, and their logos belong to T3 Tools, Inc. The screenshots show them only because this interface runs inside the T3 Code app, and the projects and chats in them are made up. The license covers the code, not those names and logos. See [TRADEMARK.md](./TRADEMARK.md) before you publish a fork of your own.
