import { useNavigate } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";

import { newMessageId, newThreadId } from "../../lib/utils";
import { threadEnvironment } from "../../state/threads";
import { DEFAULT_INTERACTION_MODE } from "../../types";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { toastManager } from "../ui/toast";

/**
 * Starts a new chat that carries on from one a usage limit stopped. It reads only as much of the
 * old chat as it needs, so none of that history is paid for up front.
 */
export function useContinueInNewChat() {
  const gt = useGT();
  const navigate = useNavigate();
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });

  return async (thread: EnvironmentThreadShell) => {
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
          text: `Continue the work from the chat "${thread.title}" (T3 thread id ${thread.id}), which a usage limit stopped. Read it with t3_thread_read, newest messages first and only as far back as you need, then finish what was left.`,
          attachments: [],
        },
        ...settings,
        titleSeed: thread.title,
        bootstrap: {
          createThread: {
            projectId: thread.projectId,
            title: thread.title,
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
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, threadId)),
    });
  };
}
