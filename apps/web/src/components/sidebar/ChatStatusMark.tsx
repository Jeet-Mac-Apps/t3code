import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { useGT } from "gt-react";
import { CheckIcon } from "lucide-react";

import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";

export type ChatStatus = "working" | "needs-you" | "failed" | "done";

/** What a chat has to say in a list, or null when it is read and quiet. */
export function useChatStatus(thread: EnvironmentThreadShell | null): ChatStatus | null {
  const localLastVisitedAt = useUiStateStore((state) =>
    thread === null
      ? undefined
      : state.threadLastVisitedAtById[
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
        ],
  );
  if (thread === null) return null;
  const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, localLastVisitedAt);
  const status = resolveThreadListRowStatus({ ...thread, lastVisitedAt });
  // A chat can still be running while it waits for an answer.
  if (status === "input" || status === "action" || status === "request") return "needs-you";
  if (isThreadWorking(thread)) return "working";
  if (status === "failed") return "failed";
  return hasUnseenCompletion({ ...thread, lastVisitedAt }) ? "done" : null;
}

export function useChatStatusLabel(status: ChatStatus | null): string | null {
  const gt = useGT();
  if (status === null) return null;
  return {
    working: gt`Working`,
    "needs-you": gt`Needs you`,
    failed: gt`Failed`,
    done: gt`Done`,
  }[status];
}

export function ChatStatusMark({ status }: { status: ChatStatus | null }) {
  const label = useChatStatusLabel(status);
  if (status === null || label === null) return null;
  if (status === "working") {
    return (
      <span role="img" aria-label={label} className="relative flex size-4 shrink-0">
        <span className="absolute inset-0.5 animate-spin rounded-full border-2 border-primary/25 border-t-primary group-hover/chat:hidden motion-reduce:animate-none" />
        <CheckIcon aria-hidden className="hidden size-4 text-primary group-hover/chat:block" />
      </span>
    );
  }
  if (status === "done") {
    return <CheckIcon role="img" aria-label={label} className="size-4 shrink-0 text-success" />;
  }
  return (
    <span
      role="img"
      aria-label={label}
      className="flex size-4 shrink-0 items-center justify-center"
    >
      <span
        className={
          status === "failed"
            ? "size-2 rounded-full bg-destructive"
            : "size-2 rounded-full bg-warning"
        }
      />
    </span>
  );
}
