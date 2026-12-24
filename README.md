<h1 align="center">Better T3</h1>

<p align="center">A calmer interface for the T3 Code desktop app.</p>

<p align="center">
  <strong>Unofficial.</strong> This is a personal fork based on the
  <a href="https://github.com/pingdotgg/t3code">T3 Code source code</a>.<br />
  It is not made, supported, or endorsed by T3 Tools, Inc.
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/hero-dark.webp" />
  <img src="./.github/readme/better-t3/hero-light.webp" width="100%" alt="A chat in front of a dotted planet. The answer is in the middle, the pill above the message box lists two running subagents, chats are grouped by status on the left, and a card on the right shows the branch, changes and usage limits" />
</picture>

Better T3 changes how the app looks and reads. The app itself, its server, your chats, and your agents stay exactly as they are, and one menu item takes you back to the standard interface.

## What's different

### Horizon, a quiet look

Horizon is the new default theme. It is black, white and gray, so the color that is left means something. Use it light or dark, plain or with a planet behind the chat. Text is set in Geist Mono. Every other theme and font is still there.

<img src="./.github/readme/better-t3/horizon.webp" width="100%" alt="A new chat on the Planet version of Horizon, split down the middle: light on the left, dark on the right" />

### One answer at a time

An agent that waits for others used to leave a trail of half answers. Now you read the latest one. Everything it said before is one line above it, a click away.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/updates-dark.webp" />
  <img src="./.github/readme/better-t3/updates-light.webp" width="100%" alt="The earlier updates of an answer, opened: each is one line with its time, and one is unfolded to show the work and text behind it. The final answer is below" />
</picture>

### Subagents and side chats open beside you

Click a subagent or a side chat, and it opens next to the chat you are in. You can read what it is doing without losing your place.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/side-dark.webp" />
  <img src="./.github/readme/better-t3/side-light.webp" width="100%" alt="A chat on the left and one of its subagents open in the side panel on the right" />
</picture>

### Drag anything into your message

Drop a chat, subagent, pull request, issue, or file on the chat, and it becomes a reference the agent can follow. A small chip with its name follows your pointer until you let go. You can start from the sidebar, the side panel, the pill, or a link in an answer.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/drag-dark.webp" />
  <img src="./.github/readme/better-t3/drag-light.webp" width="100%" alt="A subagent being dragged over the chat. A chip with its name is at the pointer, a label says Drop to add to your message, and the message box already refers to a subagent, issue 12 and a file" />
</picture>

### Quotes that stay out of the way

Quote part of an answer, add a note, and send. The quote looks the same in the chat as it did while you typed it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/quotes-dark.webp" />
  <img src="./.github/readme/better-t3/quotes-light.webp" width="100%" alt="A sent message with two quotes in purple, each followed by a short note" />
</picture>

### Limits you can read at a glance

Each bar shows what you have left and when it resets. The small mark shows where you would be at an even pace.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/usage-dark.webp" />
  <img src="./.github/readme/better-t3/usage-light.webp" width="100%" alt="The usage page, with session and weekly limit bars for Claude and Codex" />
</picture>

### And the small things

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/sections-dark.webp" />
        <img src="./.github/readme/better-t3/sections-light.webp" width="100%" alt="Two parts of the sidebar: chats under Needs you and Groups, and chats under Working and Idle" />
      </picture>
      <br /><strong>A sidebar sorted by what matters</strong><br />
      Chats that need you come first, then your groups, then the ones at work, then the idle ones.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/notices-dark.webp" />
        <img src="./.github/readme/better-t3/notices-light.webp" width="100%" alt="Three pills: waiting on 2 subagents, usage limit reached with the time it resets, and branch changed with a button to restore it" />
      </picture>
      <br /><strong>One pill for everything</strong><br />
      What the agent does or waits for, a usage limit, and a changed branch take turns in the same pill, above the message box. What is behind it is one click away.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/marks-dark.webp" />
        <img src="./.github/readme/better-t3/marks-light.webp" width="100%" alt="Ten small dot marks with their names. Thinking, searching, running a command, editing and waiting are moving. Done, failed, asking you, side chat and merged back are still" />
      </picture>
      <br /><strong>One set of dot marks</strong><br />
      Each kind of work has its own mark, which moves while the agent works and settles when it is done.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/details-dark.webp" />
        <img src="./.github/readme/better-t3/details-light.webp" width="100%" alt="Two details cards: one for a chat with two running subagents and a side chat, and a shorter one for a chat without any" />
      </picture>
      <br /><strong>A details card that says only what matters</strong><br />
      It shows the branch, its changes and your limits, and adds one line for subagents and one for side chats when a chat has some.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/colors-dark.webp" />
        <img src="./.github/readme/better-t3/colors-light.webp" width="100%" alt="Part of an answer with three file names in blue and two subagent names in purple" />
      </picture>
      <br /><strong>Three colors for references</strong><br />
      Files are blue, conversations are purple, and tools are orange, so you can tell what a name is before you read it.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/better-t3/github-dark.webp" />
        <img src="./.github/readme/better-t3/github-light.webp" width="100%" alt="A contribution calendar with a total of 1,284, above the links for settings, pull requests and usage" />
      </picture>
      <br /><strong>Your GitHub year</strong><br />
      Your contributions sit at the bottom of the sidebar with the total for the year, and you can turn them off.
    </td>
  </tr>
</table>

A few more:

- Comment on a region of a PDF, an image, or an HTML preview with **⌥⌘C**.
- Usage opens as a full page, and you can pick your own range of dates.
- Pictures that are slow to load, or still being made, appear through a mosaic.
- When the sidebar is closed, its button counts the chats that finished or need you.
- With T3 Code's thread groups turned on, each group folds under its name in the sidebar.
- Canceling a voice recording of 10 seconds or more asks you first.

Everything else comes from T3 Code: Claude Code, Codex, and other agents in one place, on your own subscriptions, with Git built in. The [docs](./docs/README.md) cover it.

## Install

You need a Mac with [T3 Code (Nightly)](https://t3.codes/download), updated to the latest version. A custom frontend runs with your desktop permissions, so install it only if you trust this code.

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

Keep the clone outside `~/Documents`, `~/Desktop` and `~/Downloads`, or macOS will ask you to let the background updater in.

Then choose **View → Use Custom Frontend…** in T3 Code, pick the folder the script prints, and choose **Trust and Use**. The [install guide](./docs/custom-frontend/agent-install.md) lists what the script needs and how to fix common problems.

| To                           | Do this                                |
| ---------------------------- | -------------------------------------- |
| Switch between the two looks | Press **⇧⌘F**                          |
| Go back to the standard one  | **View → Restore Bundled Frontend**    |
| Remove Better T3             | `scripts/custom-frontend/uninstall.sh` |

When T3 Code updates, Better T3 merges the new version and rebuilds itself. If that fails, the last working build stays in place.

To get new features from this repo in between:

```bash
git -C ~/Developer/better-t3 pull --no-rebase origin my-frontend
"$HOME/Library/Application Support/T3 Code Custom Frontend/update.sh" --force
```

## Contributing

If something looks wrong, press **⇧⌘F** first. If the standard interface has the same problem, read T3 Code's [CONTRIBUTING.md](./CONTRIBUTING.md) and report it [there](https://github.com/pingdotgg/t3code). If only this one has it, don't report it to them.

The [development runbook](./docs/operations/00_development.md#first-checkout) explains how to build from source.

## License and trademarks

The source code is licensed under the [MIT License](./LICENSE).

T3 Code, T3 Connect, T3 Tools, and their logos belong to T3 Tools, Inc. The screenshots show them only because this interface runs inside the T3 Code app, and the projects and chats in them are made up. The license covers the code, not those names and logos. See [TRADEMARK.md](./TRADEMARK.md) before you publish a fork of your own.
