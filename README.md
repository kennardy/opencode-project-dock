# Project Dock

Your projects and recent chats, together in **OpenCode Desktop** for macOS.

```sh
opencode plugin add github:kennardy/opencode-project-dock
```

<p align="center">
  <img src="docs/dark.png" width="248" alt="Dark sidebar with Lumen expanded and six recent chats">
  &nbsp;&nbsp;
  <img src="docs/light.png" width="248" alt="Light sidebar showing project icons and chat status indicators">
</p>

## Get started

1. Install [OpenCode Desktop and the v2 CLI](https://opencode.ai/docs/) and run the command above.
2. In **Settings → Extensions → Plugins**, review the permissions for **Project Dock** and allow it to run.
3. Open the sidebar and click **+** next to **Projects**. Drop in a folder, or choose several in Finder with ⌘ or Shift. Give the project a name, icon and color.

The project list starts empty. **Recent** shows local chats already known to Desktop, including chats whose tabs you closed. The screenshots use demo data.

## Keep important chats in reach

Right-click a saved chat in a project or **Recent** and choose **Pin**. The **Pinned** section appears above **Projects**. Drag a chat by its pin to reorder it. Project Dock remembers that order across restarts, even as new replies arrive.

Pinned chats stay in their project history. With **Hide duplicate chats** enabled, they disappear from **Recent** until you right-click and choose **Unpin**.

## Project icons

**Auto** shows the icon OpenCode found for your project. For a group, it checks the workspace first, then the folders in order. If no icon is available, you’ll see the project’s initial.

Open **… → Edit project** to pick a specific folder’s icon, choose a built-in symbol, or select the initial. Hover over a detected icon to see its folder. Click **Auto** to follow OpenCode again. Your choice appears in the sidebar and the new chat picker.

Existing custom icons and colors are preserved. Project Dock reads embedded images from the local OpenCode server and stores only your selection. It never downloads icons from external sites.

## Work from the sidebar

| To… | Do this |
| --- | --- |
| Resume a chat | Expand a project, or look in **Recent**. **Show more** loads another 50 chats. |
| Start a chat | Hover over a project and click **+**, or choose **My projects** in a new draft. When you copy text, the original draft and its attachments stay in their tab. |
| Reorder projects | Drag a project icon in **Manual** mode. Use **Sort and view** to sort by name or last activity. |
| Close a draft | Right-click **New chat** and choose **Close draft**. Project Dock asks for confirmation if the draft has content or is in a background tab. |
| See the built-in session list | Turn off **Full height** or collapse all Project Dock sections. Your tabs stay open. |
| Rename or delete a chat | Right-click its title. Deletion requires confirmation and permanently removes the entire thread, including child sessions. Project Dock blocks deletion while a known session in the thread is working. |

**Blue** marks a new background reply. Open the chat to clear it. **Yellow** means a question or permission request needs you. **Red** marks an error in an inactive chat. A spinner means work is in progress. Collapsed projects show activity too.

## Local data and permissions

A single folder opens directly. For multiple folders, Project Dock creates an `opencode.json` with `references` in its own data directory. Removing a project from the list keeps your files and chats. Unread tracking begins when the plugin is running; it cannot import earlier read receipts.

- `process` runs `/usr/bin/osascript` to open the macOS folder picker.
- `server-write` lets the plugin rename and delete chats through the local OpenCode API.

## Updates

Update to the latest version:

```sh
opencode plugin update github:kennardy/opencode-project-dock
```

To uninstall:

```sh
opencode plugin remove github:kennardy/opencode-project-dock
```

Tested on OpenCode Desktop 2.6.7 (GUI contract 1.23). The interface follows Desktop’s language setting: English and Russian, with English as the fallback. [Codex Pulse](https://github.com/kennardy/opencode-codex-pulse) is optional.

## Development

Desktop loads TypeScript directly. Run `bun test` for the behavior tests and `npx tsc --noEmit` with OpenCode installed in `/Applications` for the GUI type check.

Independent community plugin · [MIT](LICENSE) · Soft Radar icons adapted from [OpenCode](https://github.com/anomalyco/opencode), with the original license in each SVG.
