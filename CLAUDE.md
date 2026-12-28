@AGENTS.md

# Fork notes (branch `simple`, local only, never pushed)

- Build: commit first, then `T3CODE_DESKTOP_VERSION=0.1.18 vp run dist:desktop:dmg:arm64`. `~/Documents/Scripts/update-t3.command` installs the newest DMG in `release/` when T3 Code quits.
- `native/steady-cursor`: skips redundant `-[NSCursor set]` calls, which are slow with a customised macOS pointer. Loaded by `apps/desktop/src/electron/SteadyCursor.ts`, packaged by `scripts/build-desktop-artifact.ts`.
- `DriftScene.tsx` sets no timer while idle, unfocused or hidden; keep it that way.
- `ProjectThreadList.tsx` replaces upstream's flat sidebar list, so 35 of 39 tests in `Sidebar.browser.test.tsx` fail. Compare against that count.
- A new chat with no group joins its folder's group (`apps/web/src/lib/groupOfProject.ts`): same name, else where most of the folder's chats are, else the same for the parent folder. `useReloadClaudeSidebar.ts` must not clear the group of a chat made in T3.
- Folder menus, hand-made folders and chat drag live in `ProjectThreadList.tsx` + `sidebarFolders.ts` (localStorage). Chats in `moved` keep their group against the Claude mirror.
- Midnight Drift theme (`~/.t3/userdata/themes/midnight-drift.json`) sets `--drift-hdr` for `HdrFoot.tsx` and tints the chat strip.
- No pointerleave-based closing in the desktop app: window drag strips fire it.
- Checks: `effect-tsgo vp check <files>`; types: `effect-tsgo tsc --noEmit -p apps/web`.
- `ChatStatusMark.tsx` is the one status mark, shared by the sidebar and the Ctrl+Tab list.
