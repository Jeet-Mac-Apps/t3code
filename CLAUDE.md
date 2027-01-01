@AGENTS.md

# Fork notes (branch `simple`, public fork `jeet-mac-apps/t3code`, remote `mine`)

- After every checked change, commit and push to `mine` `simple` without asking: no branches or PRs. The only merges are upstream releases. `.vite-hooks/post-commit` pushes each commit. The fork is public: no keys or personal details.

- Build: commit first, then `T3CODE_DESKTOP_VERSION=0.1.18 vp run dist:desktop:dmg:arm64`. `~/Documents/Scripts/update-t3.command` installs the newest DMG in `release/` when T3 Code quits.
- `native/steady-cursor`: skips redundant `-[NSCursor set]` calls, which are slow with a customised macOS pointer. Loaded by `apps/desktop/src/electron/SteadyCursor.ts`, packaged by `scripts/build-desktop-artifact.ts`.
- `DriftScene.tsx` sets no timer while idle, unfocused or hidden; keep it that way.
- `ProjectThreadList.tsx` replaces upstream's flat sidebar list, so 35 of 39 tests in `Sidebar.browser.test.tsx` fail. Compare against that count.
- A new chat with no group joins its folder's group (`apps/web/src/lib/groupOfProject.ts`): same name, else where most of the folder's chats are, else the same for the parent folder. `useReloadClaudeSidebar.ts` must not clear the group of a chat made in T3.
- Folder menus, hand-made folders and chat drag live in `ProjectThreadList.tsx` + `sidebarFolders.ts` (localStorage). Chats in `moved` keep their group against the Claude mirror.
- Midnight Drift theme (`~/.t3/userdata/themes/midnight-drift.json`) keeps the chat strip blur untinted (the user rejected a tint, and an HDR line along the foot).
- Sidebar words: a "project" is a Claude group; inside are environment folders (app or cloud) and hand-made "sections". One environment only = no extra folder. Icons and colours: `sidebar/projectLooks (icon picker: CustomizeDialog; `allIcons.tsx` is only imported lazily).ts`. Cmd+R reloads the Claude mirror while the sidebar is open.
- Thread menus start with where the chat sits (`lib/chatPlace.ts`); the new-chat folder list offers only the picked project's folders (`groupOfProject` decides ownership).
- Titles renamed here (`renamed`) and project display names (`looks[id].name`) survive the Claude mirror. A new chat with nothing fitting takes the last visited chat's project (`lib/draftThreadGroup.ts`).
- The user does not want long test runs: lint, types and a build are enough unless asked.
- No pointerleave-based closing in the desktop app: window drag strips fire it.
- Checks: `effect-tsgo vp check <files>`; types: `effect-tsgo tsc --noEmit -p apps/web`.
- `ChatStatusMark.tsx` is the one status mark, shared by the sidebar and the Ctrl+Tab list.
- Claude's tools button (chat header): `apps/server/src/claudeTools/claudeTools.ts` reads costs and flips the switches in `~/.claude/settings.json`; `components/chat/ClaudeToolsButton.tsx` (a small dropdown: search + Enter, pinned (localStorage) and on first, the rest folded). Same switches as `~/.claude/bin/toggle` and Alfred's Kit.
- Chat series (`sidebar/chatSeries.ts`): "X", "X 1", "X 2" in one project show as the highest number, earlier ones behind a faint arrow (display only; working, waiting or pinned ones stay listed). "Continue in new chat" names the next number and settles the old chat.
- Upstream is merged, never rebased (`update-t3.command` merges each new stable tag). Base now: nightly `v0.1.19-nightly.20261231.7058`; keep building as 0.1.18 until stable 0.1.19 is merged.
- The update button has no timer: it asks on focus and when `release/` changes (`ElectronShell.ts`; manual: `touch release/.ready`). `update-t3.command` backs up `statev2.sqlite` before each install.
- Performance presets are in `performancePresets.ts`: Ultra efficiency = everything lowest/off, Speed = max quality.
