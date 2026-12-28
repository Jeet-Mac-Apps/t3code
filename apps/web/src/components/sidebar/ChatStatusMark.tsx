import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { useGT } from "gt-react";
import {
  CheckIcon,
  GaugeIcon,
  HandIcon,
  HourglassIcon,
  MessageCircleQuestionIcon,
  RotateCwIcon,
  ShieldQuestionIcon,
} from "lucide-react";

import { useDeadlinePassed } from "../../hooks/useDeadline";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";

export type ChatStatus =
  | "working"
  | "waiting"
  | "answer"
  | "approve"
  | "needs-you"
  | "limit"
  | "limit-reset"
  | "failed"
  | "done";

/** What a chat has to say in a list, or null when it is read and quiet. */
export function useChatStatus(thread: EnvironmentThreadShell | null): ChatStatus | null {
  const localLastVisitedAt = useUiStateStore((state) =>
    thread === null
      ? undefined
      : state.threadLastVisitedAtById[
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
        ],
  );
  const resetAt = thread?.runtime?.usageLimitResetAt ?? null;
  const resetPassed = useDeadlinePassed(resetAt === null ? null : Date.parse(resetAt));
  if (thread === null) return null;
  const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, localLastVisitedAt);
  const status = resolveThreadListRowStatus({ ...thread, lastVisitedAt });
  // A chat can still be running while it waits for an answer.
  if (status === "input") return "answer";
  if (status === "approval") return "approve";
  if (status === "action" || status === "request") return "needs-you";
  if (status === "waiting") return "waiting";
  if (isThreadWorking(thread)) return "working";
  if (status === "limited") return resetPassed ? "limit-reset" : "limit";
  if (status === "failed") return "failed";
  return hasUnseenCompletion({ ...thread, lastVisitedAt }) ? "done" : null;
}

export function useChatStatusLabel(status: ChatStatus | null): string | null {
  const gt = useGT();
  if (status === null) return null;
  return {
    working: gt`Working`,
    waiting: gt`Waiting`,
    answer: gt`Answer`,
    approve: gt`Approve`,
    "needs-you": gt`Needs you`,
    limit: gt`Limit hit`,
    "limit-reset": gt`Limit reset`,
    failed: gt`Failed`,
    done: gt`Done`,
  }[status];
}

/** States that ask for the user spell themselves out; the rest are an icon. */
const SPELLED = {
  answer: { Icon: MessageCircleQuestionIcon, tone: "text-warning" },
  approve: { Icon: ShieldQuestionIcon, tone: "text-warning" },
  "needs-you": { Icon: HandIcon, tone: "text-warning" },
  limit: { Icon: GaugeIcon, tone: "text-destructive" },
  "limit-reset": { Icon: RotateCwIcon, tone: "text-primary" },
} as const;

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
  if (status === "waiting") {
    return (
      <HourglassIcon
        role="img"
        aria-label={label}
        className="size-3.5 shrink-0 text-muted-foreground"
      />
    );
  }
  if (status === "failed") {
    return (
      <span
        role="img"
        aria-label={label}
        className="flex size-4 shrink-0 items-center justify-center"
      >
        <span className="size-2 rounded-full bg-destructive" />
      </span>
    );
  }
  const { Icon, tone } = SPELLED[status];
  return (
    <span className={`flex shrink-0 items-center gap-1 text-2xs ${tone}`}>
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}
