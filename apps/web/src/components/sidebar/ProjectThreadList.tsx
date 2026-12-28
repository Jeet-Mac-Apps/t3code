import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import {
  resolveThreadListRowStatus,
  hasUnseenCompletion,
} from "@t3tools/client-runtime/state/thread-status";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useGT } from "gt-react";
import * as Schema from "effect/Schema";
import { CheckIcon, ChevronRightIcon, CloudIcon, SquarePenIcon } from "lucide-react";
import {
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useRef,
  useState,
} from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import {
  CLAUDE_SIDEBAR_KEY,
  ClaudeSidebar,
  NO_CLAUDE_SIDEBAR,
} from "../../hooks/useReloadClaudeSidebar";
import { cn } from "../../lib/utils";
import { useProjects } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { useUiStateStore } from "../../uiStateStore";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { appOfChat } from "./appOfChat";
import { arrangeChats, type DropZone, moveChat } from "./chatArrangement";
import { writeThreadDrag } from "./threadDrag";

const EXPANDED_GROUPS_KEY = "t3code:sidebar-expanded-groups";
const ExpandedGroups = Schema.Array(Schema.String);
const ArrangementSchema = Schema.Struct({
  order: Schema.Array(Schema.String),
  parents: Schema.Record(Schema.String, Schema.String),
});
const NO_ARRANGEMENT: typeof ArrangementSchema.Type = { order: [], parents: {} };

/** Option nests; otherwise the half of the row under the pointer says before or after. */
function dropZone(event: ReactDragEvent): DropZone {
  if (event.altKey) return "into";
  const { top, height } = event.currentTarget.getBoundingClientRect();
  return event.clientY < top + height / 2 ? "before" : "after";
}

function StatusMark({ thread }: { thread: EnvironmentThreadShell }) {
  const gt = useGT();
  const threadKey = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
  const localLastVisitedAt = useUiStateStore((state) => state.threadLastVisitedAtById[threadKey]);
  const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, localLastVisitedAt);
  const status = resolveThreadListRowStatus({ ...thread, lastVisitedAt });
  if (isThreadWorking(thread)) {
    return (
      <span role="img" aria-label={gt`Working`} className="relative flex size-4 shrink-0">
        <span className="absolute inset-0.5 animate-spin rounded-full border-2 border-primary/25 border-t-primary group-hover/chat:hidden motion-reduce:animate-none" />
        <CheckIcon aria-hidden className="hidden size-4 text-primary group-hover/chat:block" />
      </span>
    );
  }
  if (status === "input" || status === "action" || status === "request") {
    return (
      <span
        role="img"
        aria-label={gt`Needs you`}
        className="flex size-4 shrink-0 items-center justify-center"
      >
        <span className="size-2 rounded-full bg-warning" />
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span
        role="img"
        aria-label={gt`Failed`}
        className="flex size-4 shrink-0 items-center justify-center"
      >
        <span className="size-2 rounded-full bg-destructive" />
      </span>
    );
  }
  if (hasUnseenCompletion({ ...thread, lastVisitedAt })) {
    return <CheckIcon role="img" aria-label={gt`Done`} className="size-4 shrink-0 text-success" />;
  }
  return null;
}

function Section(props: {
  label: string;
  count?: number;
  open: boolean;
  onToggle: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="list-none">
      <div className="group/section flex h-8 items-center gap-1 rounded-lg pr-1 hover:bg-accent/50">
        <button
          type="button"
          aria-expanded={props.open}
          onClick={props.onToggle}
          className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-left text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="min-w-0 truncate">{props.label}</span>
          {props.count === undefined ? null : (
            <span className="shrink-0 font-normal tabular-nums opacity-60">{props.count}</span>
          )}
          <ChevronRightIcon
            aria-hidden
            className={cn(
              "size-3.5 shrink-0 opacity-70 transition-transform",
              props.open && "rotate-90",
            )}
          />
        </button>
        {props.action}
      </div>
      {props.open ? <ul className="flex flex-col gap-px pt-px pb-2">{props.children}</ul> : null}
    </li>
  );
}

export function ProjectThreadList(props: {
  /** Pinned, active and snoozed chats in the order to show them. */
  threads: readonly EnvironmentThreadShell[];
  settledThreads: readonly EnvironmentThreadShell[];
  /** Every settled chat, not just the shelf's page: Claude's folders keep them. */
  allSettledThreads: readonly EnvironmentThreadShell[];
  settledCount: number;
  settledExpanded: boolean;
  onToggleSettled: () => void;
  hiddenSettledCount: number;
  onShowMoreSettled: () => void;
  olderSettled: "ready" | "loading" | "failed";
  workingExpanded: boolean;
  onToggleWorking: () => void;
  routeThreadKey: string | null;
  onOpen: (ref: ScopedThreadRef) => void;
  /** `project` is the app folder the new chat should start in. */
  onNewThread: (
    group: ThreadGroup,
    project?: { environmentId: EnvironmentId; projectId: ProjectId },
  ) => void;
  onContextMenu: (
    ref: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  onArchiveChats: (threadKeys: ReadonlyArray<string>) => void;
  onDeleteChats: (threadKeys: ReadonlyArray<string>) => void;
}) {
  const gt = useGT();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const projects = useProjects();
  const [expanded, setExpanded] = useLocalStorage(EXPANDED_GROUPS_KEY, [], ExpandedGroups);

  const [arrangement, setArrangement] = useLocalStorage(
    "t3code:sidebar-chat-arrangement",
    NO_ARRANGEMENT,
    ArrangementSchema,
  );
  const draggedChat = useRef<string | null>(null);
  const [over, setOver] = useState<{ key: string; zone: DropZone } | null>(null);
  const endDrag = () => {
    draggedChat.current = null;
    setOver(null);
  };

  const selected = useThreadSelectionStore((state) => state.selectedThreadKeys);
  /** Every chat row's key, in the order on screen. */
  const shownKeys = (from: HTMLElement) =>
    Array.from(
      from.closest("[data-chat-list]")?.querySelectorAll<HTMLElement>("[data-chat-key]") ?? [],
    );
  const handleRowKey = (event: ReactKeyboardEvent<HTMLElement>, key: string) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const store = useThreadSelectionStore.getState();
    const letter = event.key.toLowerCase();
    if (event.shiftKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      const rows = shownKeys(event.currentTarget);
      const next = rows[rows.indexOf(event.currentTarget) + (event.key === "ArrowUp" ? -1 : 1)];
      const nextKey = next?.dataset.chatKey;
      if (next && nextKey) {
        store.rangeSelectTo(
          nextKey,
          rows.map((row) => row.dataset.chatKey!),
          key,
        );
        next.focus();
      }
    } else if (!event.shiftKey && (letter === "a" || letter === "d")) {
      const keys = store.selectedThreadKeys.has(key) ? [...store.selectedThreadKeys] : [key];
      (letter === "a" ? props.onArchiveChats : props.onDeleteChats)(keys);
    } else if (event.key === "Escape" && store.selectedThreadKeys.size > 0) {
      store.clearSelection();
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const working = props.threads.filter(isThreadWorking);
  const idle = props.threads.filter((thread) => !isThreadWorking(thread));

  // `siblings` is a folder's chats; the Working and Settled shelves pass none and keep their order.
  const row = (thread: EnvironmentThreadShell, depth = 0, siblings?: ReadonlyArray<string>) => {
    const ref = scopeThreadRef(thread.environmentId, thread.id);
    const key = scopedThreadKey(ref);
    const local = thread.environmentId === primaryEnvironmentId;
    const openMenu = (event: ReactMouseEvent) => {
      event.preventDefault();
      props.onContextMenu(ref, { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
    };
    return (
      <li key={key} className="list-none" style={{ paddingLeft: `${depth * 14}px` }}>
        <button
          type="button"
          draggable
          aria-current={key === props.routeThreadKey ? "page" : undefined}
          onDragStart={(event) => {
            draggedChat.current = key;
            writeThreadDrag(event.dataTransfer, ref);
          }}
          onDragEnd={endDrag}
          onDragOver={(event) => {
            const dragged = draggedChat.current;
            if (!siblings || !dragged || dragged === key || !siblings.includes(dragged)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setOver({ key, zone: dropZone(event) });
          }}
          onDragLeave={() => setOver((current) => (current?.key === key ? null : current))}
          onDrop={(event) => {
            const dragged = draggedChat.current;
            if (!siblings || !dragged) return;
            event.preventDefault();
            setArrangement(moveChat(siblings, arrangement, dragged, key, dropZone(event)));
            endDrag();
          }}
          data-chat-key={key}
          data-thread-selection-safe
          onClick={(event) => {
            const store = useThreadSelectionStore.getState();
            if (event.shiftKey) {
              const rows = shownKeys(event.currentTarget).map((row) => row.dataset.chatKey!);
              store.rangeSelectTo(key, rows, props.routeThreadKey);
            } else if (event.metaKey) {
              store.toggleThread(key, props.routeThreadKey);
            } else {
              store.clearSelection();
              props.onOpen(ref);
            }
          }}
          onKeyDown={(event) => handleRowKey(event, key)}
          onContextMenu={openMenu}
          className={cn(
            "group/chat flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-sm transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            key === props.routeThreadKey ? "bg-accent text-foreground" : "text-foreground/80",
            selected.has(key) && "bg-primary/20 text-foreground hover:bg-primary/25",
            over?.key === key &&
              {
                before: "shadow-[inset_0_2px_0_var(--color-primary)]",
                after: "shadow-[inset_0_-2px_0_var(--color-primary)]",
                into: "bg-accent ring-2 ring-primary ring-inset",
              }[over.zone],
          )}
        >
          <span className="min-w-0 flex-1 truncate">{thread.title}</span>
          <StatusMark thread={thread} />
          {local ? null : (
            <CloudIcon
              role="img"
              aria-label={gt`Cloud or remote`}
              className="size-3.5 shrink-0 text-muted-foreground/60"
            />
          )}
        </button>
      </li>
    );
  };

  const [claude] = useLocalStorage(CLAUDE_SIDEBAR_KEY, NO_CLAUDE_SIDEBAR, ClaudeSidebar);
  // Settled chats live only on the Settled shelf.
  const filed = idle;
  // Claude lists a folder by recency, so a chat's last message here or there places it.
  const recency = (thread: EnvironmentThreadShell) =>
    Math.max(
      claude.activity[thread.id] ?? 0,
      thread.latestUserMessageAt ? Date.parse(thread.latestUserMessageAt) : 0,
    );

  const groups = new Map<string, ThreadGroup>(claude.folders.map((group) => [group.id, group]));
  for (const { group } of filed) {
    if (group && !groups.has(group.id)) groups.set(group.id, group);
  }
  const rows = (chats: ReadonlyArray<EnvironmentThreadShell>) => {
    const byKey = new Map(
      chats.map((thread) => [
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
        thread,
      ]),
    );
    const keys = [...byKey.keys()];
    return arrangeChats(keys, arrangement).map((item) =>
      row(byKey.get(item.key)!, item.depth, keys),
    );
  };

  const toggle = (id: string) =>
    setExpanded((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));
  const newChatButton = (name: string, onClick: () => void) => (
    <button
      type="button"
      aria-label={gt`New chat in ${{ group: name }}`}
      onClick={onClick}
      className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 group-hover/section:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <SquarePenIcon aria-hidden className="size-3.5" />
    </button>
  );
  // Inside a group, each app's chats get a folder of their own.
  const groupContents = (group: ThreadGroup) => {
    const chats = filed
      .filter((thread) => thread.group?.id === group.id)
      .toSorted((a, b) => recency(b) - recency(a));
    const apps = new Map<string, { project: (typeof projects)[number]; chats: typeof chats }>();
    const loose: typeof chats = [];
    for (const thread of chats) {
      const project = appOfChat(
        thread,
        projects.filter((candidate) => candidate.environmentId === thread.environmentId),
      );
      if (!project || project.title === group.name) {
        loose.push(thread);
        continue;
      }
      const entry = apps.get(project.title) ?? { project, chats: [] };
      entry.chats.push(thread);
      apps.set(project.title, entry);
    }
    return (
      <>
        {[...apps].map(([name, app]) => {
          const id = `${group.id}/${name}`;
          return (
            <Section
              key={id}
              label={name}
              open={expanded.includes(id)}
              onToggle={() => toggle(id)}
              action={newChatButton(name, () =>
                props.onNewThread(group, {
                  environmentId: app.project.environmentId,
                  projectId: app.project.id,
                }),
              )}
            >
              <li className="list-none pl-3">
                <ul className="flex flex-col gap-px">{rows(app.chats)}</ul>
              </li>
            </Section>
          );
        })}
        {rows(loose)}
      </>
    );
  };

  return (
    <ul data-chat-list className="flex flex-1 flex-col gap-0.5">
      {[...groups.values()].map((group) => (
        <Section
          key={group.id}
          label={group.name}
          open={expanded.includes(group.id)}
          onToggle={() => toggle(group.id)}
          action={newChatButton(group.name, () => props.onNewThread(group))}
        >
          {expanded.includes(group.id) ? groupContents(group) : null}
        </Section>
      ))}
      {rows(idle.filter((thread) => !thread.group))}
      <li aria-hidden className="min-h-2 flex-1 list-none" />
      {working.length > 0 ? (
        <Section
          label={gt`Working`}
          count={working.length}
          open={props.workingExpanded}
          onToggle={props.onToggleWorking}
        >
          {working.map((thread) => row(thread))}
        </Section>
      ) : null}
      {props.settledCount > 0 ? (
        <Section
          label={gt`Settled`}
          count={props.settledCount}
          open={props.settledExpanded}
          onToggle={props.onToggleSettled}
        >
          {props.settledThreads.map((thread) => row(thread))}
          {props.hiddenSettledCount > 0 ? (
            <li className="list-none">
              <button
                type="button"
                aria-disabled={props.olderSettled === "loading"}
                onClick={props.onShowMoreSettled}
                className="h-7 w-full cursor-pointer rounded-md pl-6 text-left text-xs text-muted-foreground hover:text-foreground"
              >
                {props.olderSettled === "loading"
                  ? gt`Loading`
                  : props.olderSettled === "failed"
                    ? gt`Could not load older threads. Retry`
                    : gt`Show more`}
              </button>
            </li>
          ) : null}
        </Section>
      ) : null}
    </ul>
  );
}
