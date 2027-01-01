# Built-in browser

Open **Browser** in the right panel or select a dev server in **Servers**. Use the toolbar to comment, draw or record a flow. Set viewport, recording options, default profile and link handling in **Settings → Browser**.

Web and mobile stream tabs from the [host](./remote-access.md#browser-host-setup). Streamed tabs can't use your device's passkeys. On desktop, [forward remote ports](./remote-access.md#browser-on-a-remote-environment) to use your own browser.

## Comment, draw, and record

Choose **Comment or draw** in the browser header. It opens in Comment the first time and remembers your last mode on this device. Switch tools in the toolbar, or go straight to Comment with `mod+alt+c` or Draw with `mod+alt+p`. You can change both shortcuts in **Settings → Keybindings**.

Click an element or drag over a region to comment on it, or draw on the page with pens, shapes, and text. Marks stay on the page while it scrolls, and everything you mark reaches the composer as chips with a picture. Click a comment's number to change or delete it, and use **Cover up** to hide private details from the picture. When you have something new to send, **Done** becomes **Add to chat**. Closing the tools keeps your drawing until you send the message.

Open **⋮** to float the preview over chat. For local desktop tabs, the same menu lets you capture a screenshot or record video. While recording, choose **Stop recording** in the header. Configure **Browser recording frame rate**, **Show key presses in recordings**, and **Show mouse presses in recordings** in **Settings → Browser**.

## Agent browser access

**Settings → Browser → Agent browser access** applies to the next agent session for the environment or project. Turning it off leaves explicit [Claude in Chrome](./providers-claude.md#claude-in-chrome) settings intact. Choose **Take control** before interacting with an agent's tab, then release it to resume.

## Import browser sessions

Close the source browser. In desktop **Settings → Browser → Browser profiles → Add profile**, choose **Import from** and approve any keyring prompt. This copies cookies once. Some sites require another sign-in. Check agent access before importing signed-in sessions.

- **macOS (Safari)**: Requires temporary **Full Disk Access** (grant in System Settings, quit/reopen T3 Code if macOS requires it, then reopen the import wizard). You can revoke Full Disk Access afterward.
- **Windows**: Supports Firefox, Zen, and Helium profiles using standard encryption. Other Chromium browsers use app-bound encryption and cannot be imported.
- Partitioned cookies are skipped on all platforms. Administrators can disable cookie import via [managed policy](./managed-policy.md#other-capabilities).

## Default browser on macOS

Select T3 Code in **System Settings → Desktop & Dock → Default web browser**. Switch back there too. Links open in the active browser panel or a new no-project thread.
