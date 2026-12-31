import { useNavigate } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";

import { readThreadShells } from "../../state/entities";
import { newMessageId, newThreadId } from "../../lib/utils";
import { threadEnvironment } from "../../state/threads";
import { DEFAULT_INTERACTION_MODE } from "../../types";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { toastManager } from "../ui/toast";
import { nextSeriesTitle } from "./chatSeries";

/**
 * Starts the next chat of a series and settles the old one. It reads only as much of the old chat
 * as it needs, so none of that history is paid for up front.
 */
export function useContinueInNewChat() {
  const gt = useGT();
  const navigate = useNavigate();
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });

  const updateMetadata = useAtomCommand(threadEnvironment.updateMetadata);
  const settle = useAtomCommand(threadEnvironment.settle, { reportFailure: false });

  return async (thread: EnvironmentThreadShell) => {
    const title = nextSeriesTitle(thread, readThreadShells());
    const limited = thread.latestRun?.status === "failed";
    const threadId = newThreadId();
    const createdAt = new Date().toISOString();
    const settings = {
      modelSelection: thread.modelSelection,
      runtimeMode: thread.runtimeMode,
      interactionMode: DEFAULT_INTERACTION_MODE,
    };
    const result = await startTurn({
      environmentId: thread.environmentId,
      input: {
        threadId,
        message: {
          messageId: newMessageId(),
          role: "user",
          // Read by the agent, not the user.
          // oxlint-disable-next-line t3code/no-untranslated-copy
          text: `Continue the work from the chat "${thread.title}" (T3 thread id ${thread.id}). Read it with t3_thread_read, newest messages first and only as far back as you need, then ${limited ? "finish what was left" : "say in a few lines where it stands and wait"}.`,
          attachments: [],
        },
        ...settings,
        bootstrap: {
          createThread: {
            projectId: thread.projectId,
            title,
            ...settings,
            branch: thread.branch,
            worktreePath: thread.worktreePath,
            createdAt,
            ...(thread.group ? { group: thread.group } : {}),
          },
        },
        createdAt,
      },
    });
    if (result._tag === "Failure") {
      toastManager.add({ type: "error", title: gt`Could not continue in a new chat` });
      return;
    }
    // A renamed title is never replaced by a generated one.
    void updateMetadata({
      environmentId: thread.environmentId,
      input: { threadId, title },
    });
    void settle({ environmentId: thread.environmentId, input: { threadId: thread.id } });
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, threadId)),
    });
  };
}
