import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useAtomCommand } from "../../state/use-atom-command";
import { useGT } from "gt-react";
import * as Schema from "effect/Schema";
import { ChevronRightIcon, CloudIcon, SquarePenIcon } from "lucide-react";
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
import { readLocalApi } from "../../localApi";
import { useProjects } from "../../state/entities";
import { shellEnvironment } from "../../state/shell";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { useSetThreadGroups } from "../ThreadGroupDialog";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { appOfChat } from "./appOfChat";
import { ChatStatusMark, useChatStatus } from "./ChatStatusMark";
import { arrangeChats, type DropZone, moveChat } from "./chatArrangement";
import { useSidebarFolders } from "./sidebarFolders";
import { readThreadDrag, THREAD_DRAG_TYPE, writeThreadDrag } from "./threadDrag";
import { useContinueInNewChat } from "./useContinueInNewChat";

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

function RowStatus(props: { thread: EnvironmentThreadShell; onContinue: () => void }) {
  const status = useChatStatus(props.thread);
  if (status !== "limit-reset") return <ChatStatusMark status={status} />;
  return (
    <span
      role="button"
      tabIndex={-1}
      className="rounded-md border border-primary/40 px-1.5 text-2xs text-primary hover:bg-primary/15"
      onClick={(event) => {
        event.stopPropagation();
        props.onContinue();
      }}
    >
      <ContinueLabel />
    </span>
  );
}

function ContinueLabel() {
  const gt = useGT();
  return gt`Continue in new chat`;
}

function NameInput(props: { initial: string; onDone: (name: string | null) => void }) {
  const gt = useGT();
  return (
    <input
      autoFocus
      aria-label={gt`Folder name`}
      placeholder={gt`Folder name`}
      defaultValue={props.initial}
      maxLength={80}
      onFocus={(event) => event.target.select()}
      onBlur={(event) => props.onDone(event.target.value.trim() || null)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") event.currentTarget.value = "";
        if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
      }}
      className="h-7 w-full rounded-md border border-border bg-transparent px-2.5 text-sm outline-hidden focus:border-ring"
    />
  );
}

function Section(props: {
  label: string;
  count?: number;
  open: boolean;
  onToggle: () => void;
  action?: ReactNode;
  /** A folder inside a group reads lightly slanted. */
  nested?: boolean;
  onMenu?: (position: { x: number; y: number }) => void;
  /** Takes chats dropped anywhere on the section. */
  onDropChat?: (key: string) => void;
  children: ReactNode;
}) {
  const [dropping, setDropping] = useState(false);
  const { onDropChat, onMenu } = props;
  return (
    <li
      className={cn("list-none rounded-lg", dropping && "ring-1 ring-primary/60 ring-inset")}
      onDragOver={(event) => {
        if (!onDropChat || !event.dataTransfer.types.includes(THREAD_DRAG_TYPE)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "move";
        setDropping(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(event) => {
        setDropping(false);
        const ref = readThreadDrag(event.dataTransfer);
        if (!onDropChat || !ref) return;
        event.preventDefault();
        event.stopPropagation();
        onDropChat(scopedThreadKey(ref));
      }}
    >
      <div
        className="group/section flex h-8 items-center gap-1 rounded-lg pr-1 hover:bg-accent/50"
        onContextMenu={(event) => {
          if (!onMenu) return;
          event.preventDefault();
          onMenu({ x: event.clientX, y: event.clientY });
        }}
      >
        <button
          type="button"
          aria-expanded={props.open}
          onClick={props.onToggle}
          className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-left text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className={cn("min-w-0 truncate", props.nested && "-skew-x-6")}>{props.label}</span>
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
            event.stopPropagation();
            event.dataTransfer.dropEffect = "move";
            setOver({ key, zone: dropZone(event) });
          }}
          onDragLeave={() => setOver((current) => (current?.key === key ? null : current))}
          onDrop={(event) => {
            const dragged = draggedChat.current;
            // A chat from another folder is left for the section to file.
            if (!siblings || !dragged || !siblings.includes(dragged)) return;
            event.preventDefault();
            event.stopPropagation();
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
          <RowStatus thread={thread} onContinue={() => void continueInNewChat(thread)} />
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

  const [folders, setFolders] = useSidebarFolders();
  const setThreadGroups = useSetThreadGroups();
  const continueInNewChat = useContinueInNewChat();
  const openInEditor = useAtomCommand(shellEnvironment.openInEditor, { reportFailure: false });
  /** The folder being named: a new one when `from` is null. */
  const [naming, setNaming] = useState<{ groupId: string; from: string | null } | null>(null);

  const threadsByKey = new Map(
    [...props.threads, ...props.allSettledThreads].map((thread) => [
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      thread,
    ]),
  );
  /** Puts the dragged chat, or the whole selection holding it, into a group's folder. */
  const fileChats = (group: ThreadGroup, folder: string | null, dragged: string) => {
    endDrag();
    const keys = selected.has(dragged) ? [...selected] : [dragged];
    const chats = keys.flatMap((key) => threadsByKey.get(key) ?? []);
    setFolders((current) => ({
      ...current,
      filedIn: {
        ...current.filedIn,
        ...Object.fromEntries(keys.map((key) => [key, folder ?? ""])),
      },
      moved: [...new Set([...current.moved, ...chats.map((thread) => thread.id as string)])],
    }));
    void setThreadGroups(
      chats.filter((thread) => thread.group?.id !== group.id).map((thread) => ({ thread, group })),
    );
  };

  const nameFolder = (name: string | null) => {
    const target = naming;
    setNaming(null);
    if (!target || !name || name === target.from) return;
    const { groupId, from } = target;
    setFolders((current) => {
      const names = (current.custom[groupId] ?? []).filter((other) => other !== from);
      return {
        ...current,
        custom: { ...current.custom, [groupId]: [...new Set([...names, name])] },
        filedIn:
          from === null
            ? current.filedIn
            : Object.fromEntries(
                Object.entries(current.filedIn).map(([key, folder]) => [
                  key,
                  folder === from && threadsByKey.get(key)?.group?.id === groupId ? name : folder,
                ]),
              ),
      };
    });
  };
  const removeFolder = (groupId: string, name: string) =>
    setFolders((current) => ({
      ...current,
      custom: {
        ...current.custom,
        [groupId]: (current.custom[groupId] ?? []).filter((other) => other !== name),
      },
      filedIn: Object.fromEntries(
        Object.entries(current.filedIn).filter(
          ([key, folder]) => folder !== name || threadsByKey.get(key)?.group?.id !== groupId,
        ),
      ),
    }));

  const showMenu = async <T extends string>(
    items: ReadonlyArray<{
      id: T;
      label: string;
      separatorBefore?: boolean;
      destructive?: boolean;
      disabled?: boolean;
    }>,
    position: { x: number; y: number },
  ) => (await readLocalApi()?.contextMenu.show(items, position)) ?? null;
  const copy = (text: string) => void navigator.clipboard.writeText(text);
  const keysOf = (chats: ReadonlyArray<EnvironmentThreadShell>) =>
    chats.map((thread) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)));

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
  // Inside a group, each app's chats get a folder of their own, beside the ones made by hand.
  const groupContents = (group: ThreadGroup) => {
    const chats = filed
      .filter((thread) => thread.group?.id === group.id)
      .toSorted((a, b) => recency(b) - recency(a));
    const apps = new Map<
      string,
      { project: (typeof projects)[number] | undefined; chats: typeof chats }
    >();
    const custom = folders.custom[group.id] ?? [];
    for (const name of custom) apps.set(name, { project: undefined, chats: [] });
    const loose: typeof chats = [];
    for (const thread of chats) {
      const own = projects.filter((candidate) => candidate.environmentId === thread.environmentId);
      const moved =
        folders.filedIn[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))];
      const project =
        moved === undefined ? appOfChat(thread, own) : own.find((other) => other.title === moved);
      const name = moved ?? project?.title;
      if (!name || name === group.name) {
        loose.push(thread);
        continue;
      }
      const entry = apps.get(name) ?? { project, chats: [] };
      entry.project ??= project;
      entry.chats.push(thread);
      apps.set(name, entry);
    }

    const folderMenu = async (
      name: string,
      app: { project: (typeof projects)[number] | undefined; chats: typeof chats },
      position: { x: number; y: number },
    ) => {
      const { project } = app;
      const isCustom = custom.includes(name);
      const picked = await showMenu(
        [
          { id: "new", label: gt`New chat` },
          ...(project
            ? [
                { id: "reveal", label: gt`Show in Finder`, separatorBefore: true },
                { id: "path", label: gt`Copy path` },
              ]
            : []),
          { id: "name", label: gt`Copy name`, separatorBefore: !project },
          ...(isCustom
            ? [
                { id: "rename", label: gt`Rename folder`, separatorBefore: true },
                { id: "remove", label: gt`Remove folder` },
              ]
            : []),
          {
            id: "archive",
            label: gt`Archive all chats`,
            separatorBefore: true,
            destructive: true,
            disabled: app.chats.length === 0,
          },
        ],
        position,
      );
      if (picked === "new") {
        props.onNewThread(
          group,
          project && { environmentId: project.environmentId, projectId: project.id },
        );
      } else if (picked === "reveal" && project) {
        void openInEditor({
          environmentId: project.environmentId,
          input: { cwd: project.workspaceRoot, editor: "file-manager" },
        });
      } else if (picked === "path" && project) copy(project.workspaceRoot);
      else if (picked === "name") copy(name);
      else if (picked === "rename") setNaming({ groupId: group.id, from: name });
      else if (picked === "remove") removeFolder(group.id, name);
      else if (picked === "archive") props.onArchiveChats(keysOf(app.chats));
    };

    return (
      <>
        {naming?.groupId === group.id && naming.from === null ? (
          <li className="list-none pl-2">
            <NameInput initial="" onDone={nameFolder} />
          </li>
        ) : null}
        {[...apps].map(([name, app]) => {
          const id = `${group.id}/${name}`;
          if (naming?.groupId === group.id && naming.from === name) {
            return (
              <li key={id} className="list-none pl-2">
                <NameInput initial={name} onDone={nameFolder} />
              </li>
            );
          }
          return (
            <Section
              key={id}
              nested
              label={name}
              open={expanded.includes(id)}
              onToggle={() => toggle(id)}
              onMenu={(position) => void folderMenu(name, app, position)}
              onDropChat={(key) => fileChats(group, name, key)}
              action={newChatButton(name, () =>
                props.onNewThread(
                  group,
                  app.project && {
                    environmentId: app.project.environmentId,
                    projectId: app.project.id,
                  },
                ),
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

  const groupMenu = async (group: ThreadGroup, position: { x: number; y: number }) => {
    const chats = filed.filter((thread) => thread.group?.id === group.id);
    const picked = await showMenu(
      [
        { id: "new", label: gt`New chat` },
        { id: "folder", label: gt`New folder` },
        { id: "collapse", label: gt`Collapse all folders`, separatorBefore: true },
        { id: "name", label: gt`Copy name` },
        {
          id: "archive",
          label: gt`Archive all chats`,
          separatorBefore: true,
          destructive: true,
          disabled: chats.length === 0,
        },
      ],
      position,
    );
    if (picked === "new") props.onNewThread(group);
    else if (picked === "folder") {
      setExpanded((ids) => (ids.includes(group.id) ? ids : [...ids, group.id]));
      setNaming({ groupId: group.id, from: null });
    } else if (picked === "collapse") {
      setExpanded((ids) => ids.filter((id) => !id.startsWith(`${group.id}/`)));
    } else if (picked === "name") copy(group.name);
    else if (picked === "archive") props.onArchiveChats(keysOf(chats));
  };

  return (
    <ul data-chat-list className="flex flex-1 flex-col gap-0.5">
      {[...groups.values()].map((group) => (
        <Section
          key={group.id}
          label={group.name}
          open={expanded.includes(group.id)}
          onToggle={() => toggle(group.id)}
          onMenu={(position) => void groupMenu(group, position)}
          onDropChat={(key) => fileChats(group, null, key)}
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
