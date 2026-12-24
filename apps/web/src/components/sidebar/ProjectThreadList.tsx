import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import {
  resolveThreadListRowStatus,
  hasUnseenCompletion,
} from "@t3tools/client-runtime/state/thread-status";
import type { ContextMenuSource, ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import * as Schema from "effect/Schema";
import { CheckIcon, ChevronRightIcon, CloudIcon, LaptopIcon, SquarePenIcon } from "lucide-react";
import {
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useRef,
  useState,
} from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn } from "../../lib/utils";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { useUiStateStore } from "../../uiStateStore";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { arrangeChats, type DropZone, moveChat } from "./chatArrangement";
import { ProjectLook } from "./ProjectLook";
import { writeThreadDrag } from "./threadDrag";

const COLLAPSED_PROJECTS_KEY = "t3code:sidebar-collapsed-projects";
const CollapsedProjects = Schema.Array(Schema.String);
const PROJECT_DRAG_TYPE = "application/x-t3-project-folder";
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
  /** A project folder's coloured icon. Without one this is a shelf, which shows its count. */
  icon?: ReactNode;
  count?: number;
  open: boolean;
  onToggle: () => void;
  action?: ReactNode;
  onContextMenu?: ((event: ReactMouseEvent) => void) | undefined;
  onDragProject?: ((dragging: boolean) => void) | undefined;
  onDropProject?: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <li className="mt-4 list-none first:mt-0">
      <div className="group/section flex items-center gap-1">
        {props.icon}
        <button
          type="button"
          aria-expanded={props.open}
          onClick={props.onToggle}
          onContextMenu={props.onContextMenu}
          draggable={!!props.onDragProject}
          onDragStart={(event) => {
            event.dataTransfer.setData(PROJECT_DRAG_TYPE, "");
            event.dataTransfer.effectAllowed = "move";
            props.onDragProject?.(true);
          }}
          onDragEnd={() => props.onDragProject?.(false)}
          onDragOver={(event) => {
            if (!props.onDropProject || !event.dataTransfer.types.includes(PROJECT_DRAG_TYPE))
              return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
          }}
          onDrop={(event) => {
            if (!props.onDropProject || !event.dataTransfer.types.includes(PROJECT_DRAG_TYPE))
              return;
            event.preventDefault();
            props.onDropProject();
          }}
          className="flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="min-w-0 truncate">{props.label}</span>
          {props.count === undefined ? null : (
            <span className="shrink-0 font-normal tabular-nums opacity-60">{props.count}</span>
          )}
        </button>
        {props.action}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={props.onToggle}
          className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
        >
          <ChevronRightIcon
            className={cn("size-4 transition-transform", props.open && "rotate-90")}
          />
        </button>
      </div>
      {props.open ? <ul className="flex flex-col gap-1 pt-1">{props.children}</ul> : null}
    </li>
  );
}

export function ProjectThreadList(props: {
  projectGroups: readonly SidebarProjectSnapshot[];
  /** Pinned, active and snoozed chats in the order to show them. */
  threads: readonly EnvironmentThreadShell[];
  settledThreads: readonly EnvironmentThreadShell[];
  settledCount: number;
  settledExpanded: boolean;
  onToggleSettled: () => void;
  hiddenSettledCount: number;
  onShowMoreSettled: () => void;
  workingExpanded: boolean;
  onToggleWorking: () => void;
  routeThreadKey: string | null;
  /** A project scope is picked, so projects without chats are not listed. */
  scoped: boolean;
  onOpen: (ref: ScopedThreadRef) => void;
  onNewThread: (ref: ScopedProjectRef) => void;
  onContextMenu: (
    ref: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  onProjectContextMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  onDragProject: (projectKey: string | null) => void;
  onDropProject: (group: SidebarProjectSnapshot) => void;
  onArchiveChats: (threadKeys: ReadonlyArray<string>) => void;
  onDeleteChats: (threadKeys: ReadonlyArray<string>) => void;
}) {
  const gt = useGT();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const [collapsed, setCollapsed] = useLocalStorage(COLLAPSED_PROJECTS_KEY, [], CollapsedProjects);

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
      <li key={key} className="list-none" style={{ paddingLeft: `${depth * 18}px` }}>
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
            "group/chat flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg pr-3 pl-7 text-left text-base hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            key === props.routeThreadKey ? "bg-accent text-foreground" : "text-foreground/75",
            selected.has(key) && "bg-primary/20 text-foreground",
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
          {local ? (
            <LaptopIcon
              role="img"
              aria-label={gt`On this Mac`}
              className="size-3.5 shrink-0 text-muted-foreground/60"
            />
          ) : (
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

  return (
    <ul data-chat-list className="flex flex-1 flex-col gap-0.5">
      {props.projectGroups.map((group) => {
        const members = new Set(
          group.memberProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`),
        );
        const chats = idle.filter((thread) =>
          members.has(`${thread.environmentId}:${thread.projectId}`),
        );
        if (props.scoped && chats.length === 0) return null;
        const open = !collapsed.includes(group.projectKey);
        const byKey = new Map(
          chats.map((thread) => [
            scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
            thread,
          ]),
        );
        const keys = [...byKey.keys()];
        const target = group.memberProjects[0];
        return (
          <Section
            key={group.projectKey}
            label={group.displayName}
            icon={<ProjectLook projectKey={group.projectKey} name={group.displayName} />}
            open={open}
            onContextMenu={(event) => {
              event.preventDefault();
              props.onProjectContextMenu(
                group,
                { x: event.clientX, y: event.clientY },
                contextMenuSourceOf(event),
              );
            }}
            onDragProject={(dragging) => props.onDragProject(dragging ? group.projectKey : null)}
            onDropProject={() => props.onDropProject(group)}
            onToggle={() =>
              setCollapsed((keys) =>
                open ? [...keys, group.projectKey] : keys.filter((key) => key !== group.projectKey),
              )
            }
            action={
              target ? (
                <button
                  type="button"
                  aria-label={gt`New chat in ${{ project: group.displayName }}`}
                  onClick={() =>
                    props.onNewThread(scopeProjectRef(target.environmentId, target.id))
                  }
                  className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 group-hover/section:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <SquarePenIcon aria-hidden className="size-3.5" />
                </button>
              ) : null
            }
          >
            {arrangeChats(keys, arrangement).map((item) =>
              row(byKey.get(item.key)!, item.depth, keys),
            )}
          </Section>
        );
      })}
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
                onClick={props.onShowMoreSettled}
                className="h-7 w-full cursor-pointer rounded-md pl-6 text-left text-xs text-muted-foreground hover:text-foreground"
              >
                {gt`Show more`}
              </button>
            </li>
          ) : null}
        </Section>
      ) : null}
    </ul>
  );
}
