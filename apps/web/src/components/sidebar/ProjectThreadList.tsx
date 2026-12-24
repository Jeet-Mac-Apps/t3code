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
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn } from "../../lib/utils";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useUiStateStore } from "../../uiStateStore";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { writeThreadDrag } from "./threadDrag";

const COLLAPSED_PROJECTS_KEY = "t3code:sidebar-collapsed-projects";
const CollapsedProjects = Schema.Array(Schema.String);
const PROJECT_DRAG_TYPE = "application/x-t3-project-folder";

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
  count: number;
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
          <ChevronRightIcon
            aria-hidden
            className={cn("size-3.5 shrink-0 transition-transform", props.open && "rotate-90")}
          />
          <span className="min-w-0 truncate">{props.label}</span>
          <span className="shrink-0 font-normal tabular-nums opacity-60">{props.count}</span>
        </button>
        {props.action}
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
}) {
  const gt = useGT();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const [collapsed, setCollapsed] = useLocalStorage(COLLAPSED_PROJECTS_KEY, [], CollapsedProjects);

  const working = props.threads.filter(isThreadWorking);
  const idle = props.threads.filter((thread) => !isThreadWorking(thread));

  const row = (thread: EnvironmentThreadShell) => {
    const ref = scopeThreadRef(thread.environmentId, thread.id);
    const key = scopedThreadKey(ref);
    const local = thread.environmentId === primaryEnvironmentId;
    const openMenu = (event: ReactMouseEvent) => {
      event.preventDefault();
      props.onContextMenu(ref, { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
    };
    return (
      <li key={key} className="list-none">
        <button
          type="button"
          draggable
          aria-current={key === props.routeThreadKey ? "page" : undefined}
          onDragStart={(event) => writeThreadDrag(event.dataTransfer, ref)}
          onClick={() => props.onOpen(ref)}
          onContextMenu={openMenu}
          className={cn(
            "group/chat flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg pr-3 pl-7 text-left text-base hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            key === props.routeThreadKey ? "bg-accent text-foreground" : "text-foreground/75",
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
    <ul className="flex flex-1 flex-col gap-0.5">
      {props.projectGroups.map((group) => {
        const members = new Set(
          group.memberProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`),
        );
        const chats = idle.filter((thread) =>
          members.has(`${thread.environmentId}:${thread.projectId}`),
        );
        if (props.scoped && chats.length === 0) return null;
        const open = !collapsed.includes(group.projectKey);
        const target = group.memberProjects[0];
        return (
          <Section
            key={group.projectKey}
            label={group.displayName}
            count={chats.length}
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
            {chats.map(row)}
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
          {working.map(row)}
        </Section>
      ) : null}
      {props.settledCount > 0 ? (
        <Section
          label={gt`Settled`}
          count={props.settledCount}
          open={props.settledExpanded}
          onToggle={props.onToggleSettled}
        >
          {props.settledThreads.map(row)}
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
