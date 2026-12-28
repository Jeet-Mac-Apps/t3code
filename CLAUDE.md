@AGENTS.md

# Fork notes (branch `simple`, local only, never pushed)

- Build: commit first, then `T3CODE_DESKTOP_VERSION=0.1.18 vp run dist:desktop:dmg:arm64`. `~/Documents/Scripts/update-t3.command` installs the newest DMG in `release/` when T3 Code quits.
- `native/steady-cursor`: skips redundant `-[NSCursor set]` calls, which are slow with a customised macOS pointer. Loaded by `apps/desktop/src/electron/SteadyCursor.ts`, packaged by `scripts/build-desktop-artifact.ts`.
- `DriftScene.tsx` sets no timer while idle, unfocused or hidden; keep it that way.
- `ProjectThreadList.tsx` replaces upstream's flat sidebar list, so 35 of 39 tests in `Sidebar.browser.test.tsx` fail. Compare against that count.
- A new chat with no group joins its folder's group (`apps/web/src/lib/groupOfProject.ts`): same name, else where most of the folder's chats are, else the same for the parent folder. `useReloadClaudeSidebar.ts` must not clear the group of a chat made in T3.
- `ChatStatusMark.tsx` is the one status mark, shared by the sidebar and the Ctrl+Tab list.
