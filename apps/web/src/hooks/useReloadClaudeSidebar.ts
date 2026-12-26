import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useGT } from "gt-react";
import { useState } from "react";

import { toastManager } from "~/components/ui/toast";
import { randomUUID } from "~/lib/utils";
import {
  agentSessionImport,
  agentSessionScanNow,
  claudeDesktopSidebar,
} from "~/state/agentSessions";
import { readThreadShells } from "~/state/entities";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";

/** Brings the sidebar up to date with Claude Desktop: new chats and their groups. */
export function useReloadClaudeSidebar() {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  const readDesktop = useAtomCommand(claudeDesktopSidebar);
  const scan = useAtomCommand(agentSessionScanNow);
  const importSessions = useAtomCommand(agentSessionImport);
  const setGroup = useAtomCommand(threadEnvironment.setGroup);
  const [isReloading, setReloading] = useState(false);

  const reload = async () => {
    if (environmentId === null) return;
    setReloading(true);
    try {
      const [desktop, scanned] = await Promise.all([
        readDesktop({ environmentId, input: {} }),
        scan({ environmentId, input: {} }),
      ]);
      if (desktop._tag === "Failure") throw squashAtomCommandFailure(desktop);
      if (scanned._tag === "Failure") throw squashAtomCommandFailure(scanned);

      const folders = new Set(desktop.value.sessions.map((session) => session.cwd));
      let added = 0;
      // One at a time: each import reads many transcripts.
      for (const { projectId, path } of scanned.value.candidates) {
        if (projectId === undefined || !folders.has(path)) continue;
        const imported = await importSessions({ environmentId, input: { projectId } });
        if (imported._tag === "Success") added += imported.value.importedCount;
      }

      const threads = readThreadShells().filter((thread) => thread.environmentId === environmentId);
      const groups = new Map<string, ThreadGroup>(
        threads.flatMap((thread) =>
          thread.group ? [[thread.group.name, thread.group] as const] : [],
        ),
      );
      for (const session of desktop.value.sessions) {
        if (session.group === null) continue;
        const thread = threads.find((entry) => entry.id.endsWith(`:${session.cliSessionId}`));
        if (!thread || thread.group?.name === session.group) continue;
        const group = groups.get(session.group) ?? { id: randomUUID(), name: session.group };
        groups.set(group.name, group);
        await setGroup({
          environmentId,
          input: { threadId: thread.id, group, expectedGroup: thread.group ?? null },
        });
      }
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
