import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { ClaudeDesktopSidebarResult } from "@t3tools/contracts/agentSessions";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { toastManager } from "~/components/ui/toast";
import {
  agentSessionImport,
  agentSessionScanNow,
  claudeDesktopSidebar,
} from "~/state/agentSessions";
import { readThreadShells } from "~/state/entities";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";

import {
  NO_SIDEBAR_FOLDERS,
  SIDEBAR_FOLDERS_KEY,
  SidebarFolders,
} from "../components/sidebar/sidebarFolders";
import { getLocalStorageItem, useLocalStorage } from "./useLocalStorage";

const SYNC_INTERVAL_MS = 30_000;

/** What the folder list needs from Claude Desktop: its folders and when each chat last moved. */
export const CLAUDE_SIDEBAR_KEY = "t3code:claude-desktop-sidebar";
export const ClaudeSidebar = Schema.Struct({
  folders: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
  activity: Schema.Record(Schema.String, Schema.Number),
});
export const NO_CLAUDE_SIDEBAR: typeof ClaudeSidebar.Type = { folders: [], activity: {} };

/** Keeps the sidebar a mirror of Claude Desktop: chats, folders, titles, order and archive. */
export function useReloadClaudeSidebar() {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  const readDesktop = useAtomCommand(claudeDesktopSidebar);
  const scan = useAtomCommand(agentSessionScanNow);
  const importSessions = useAtomCommand(agentSessionImport);
  const setGroup = useAtomCommand(threadEnvironment.setGroup);
  const updateMetadata = useAtomCommand(threadEnvironment.updateMetadata);
  const archive = useAtomCommand(threadEnvironment.archive);
  const [, setSidebar] = useLocalStorage(CLAUDE_SIDEBAR_KEY, NO_CLAUDE_SIDEBAR, ClaudeSidebar);
  const [isReloading, setReloading] = useState(false);
  const running = useRef(false);
  // Chats an import already tried, so one that cannot be imported is not retried every pass.
  const tried = useRef(new Set<string>());

  const readSidebar = async (id: NonNullable<typeof environmentId>) => {
    const result = await readDesktop({ environmentId: id, input: {} });
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
    return result.value;
  };

  const importMissing = async (
    id: NonNullable<typeof environmentId>,
    missing: ClaudeDesktopSidebarResult["sessions"],
  ) => {
    for (const session of missing) tried.current.add(session.cliSessionId);
    const scanned = await scan({ environmentId: id, input: {} });
    if (scanned._tag === "Failure") throw squashAtomCommandFailure(scanned);
    const folders = new Set(missing.map((session) => session.cwd));
    let added = 0;
    // One at a time: each import reads many transcripts.
    for (const { projectId, path } of scanned.value.candidates) {
      if (projectId === undefined || !folders.has(path)) continue;
      const imported = await importSessions({ environmentId: id, input: { projectId } });
      if (imported._tag === "Success") added += imported.value.importedCount;
    }
    return added;
  };

  const sync = async (retry: boolean) => {
    if (environmentId === null || running.current) return 0;
    running.current = true;
    try {
      if (retry) tried.current.clear();
      let desktop = await readSidebar(environmentId);
      const missing = desktop.sessions.filter(
        (session) =>
          !session.isArchived &&
          session.threadIds.length === 0 &&
          !tried.current.has(session.cliSessionId),
      );
      let added = 0;
      if (missing.length > 0) {
        added = await importMissing(environmentId, missing);
        desktop = await readSidebar(environmentId);
      }

      const threads = new Map(
        readThreadShells()
          .filter((thread) => thread.environmentId === environmentId)
          .map((thread) => [thread.id as string, thread]),
      );
      const folders = new Map(desktop.folders.map((folder) => [folder.name, folder]));
      const stored = getLocalStorageItem(SIDEBAR_FOLDERS_KEY, SidebarFolders) ?? NO_SIDEBAR_FOLDERS;
      const moved = new Set(stored.moved);
      const renamed = new Set(stored.renamed);
      const activity: Record<string, number> = {};
      for (const session of desktop.sessions) {
        const [thread, ...copies] = session.threadIds.flatMap((id) => threads.get(id) ?? []);
        // Only imported copies are archived; a thread made in T3 is never dropped as one.
        for (const copy of copies) {
          if (!/^(claude-)?import:/.test(copy.id)) continue;
          await archive({ environmentId, input: { threadId: copy.id } });
        }
        if (!thread) continue;
        const threadId = ThreadId.make(thread.id);
        if (session.isArchived) {
          await archive({ environmentId, input: { threadId } });
          continue;
        }
        activity[threadId] = session.lastActivityAt;
        const folder = session.group === null ? null : (folders.get(session.group) ?? null);
        // Claude does not know the group a chat started here was given.
        const keepsOwnGroup = folder === null && !/^(claude-)?import:/.test(thread.id);
        if (
          !keepsOwnGroup &&
          !moved.has(thread.id) &&
          (thread.group?.id !== folder?.id || thread.group?.name !== folder?.name)
        ) {
          await setGroup({
            environmentId,
            input: { threadId, group: folder, expectedGroup: thread.group ?? null },
          });
        }
        const title = session.title.trim();
        if (title !== "" && title !== thread.title && !renamed.has(thread.id)) {
          await updateMetadata({ environmentId, input: { threadId, title } });
        }
      }
      setSidebar({ folders: desktop.folders, activity });
      return added;
    } finally {
      running.current = false;
    }
  };

  const syncQuietly = useEffectEvent(() => {
    // The next pass tries again, and the reload button reports what is wrong.
    if (document.hasFocus()) void sync(false).catch(() => undefined);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the sidebar in step with Claude Desktop's files, on a timer and on focus
  useEffect(() => {
    if (environmentId === null) return;
    const run = () => syncQuietly();
    // The first pass waits for the thread list to arrive.
    const first = window.setTimeout(run, 3_000);
    const timer = window.setInterval(run, SYNC_INTERVAL_MS);
    window.addEventListener("focus", run);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener("focus", run);
    };
  }, [environmentId]);

  const reload = async () => {
    setReloading(true);
    try {
      const added = await sync(true);
      toastManager.add({ type: "success", title: gt`Sidebar reloaded, ${{ added }} new chats` });
    } catch (error) {
      toastManager.add({
        type: "error",
        title: gt`Could not reload from Claude`,
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setReloading(false);
    }
  };

  return { reload, isReloading };
}
