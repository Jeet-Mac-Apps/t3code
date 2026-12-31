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
import { threadEnvironment } from "../../state/threads";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { useSetThreadGroups } from "../ThreadGroupDialog";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { appOfChat } from "./appOfChat";
import { ChatStatusMark, useChatStatus } from "./ChatStatusMark";
import { projectLook } from "./projectLooks";
import { CustomizeDialog } from "./CustomizeDialog";
import { ProjectGlyph } from "./glyphs";
import { chatSeries } from "./chatSeries";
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

function NameInput(props: {
  initial: string;
  label?: string;
  onDone: (name: string | null) => void;
}) {
  const gt = useGT();
  return (
    <input
      autoFocus
      aria-label={props.label ?? gt`Folder name`}
      placeholder={props.label ?? gt`Folder name`}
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
  /** A project reads bold; a folder or section inside it semibold and lightly slanted. */
  level?: "project" | "folder";
  icon?: ReactNode;
  /** The project's colour, drawn as a guide line beside its contents. */
  tint?: string | undefined;
  onMenu?: (position: { x: number; y: number }) => void;
  /** Takes chats dropped anywhere on the section. */
  onDropChat?: (key: string) => void;
  onRename?: () => void;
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
          onDoubleClick={props.onRename}
          className={cn(
            "flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-sm hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            props.level === "project"
              ? "font-bold text-foreground"
              : props.level === "folder"
                ? "font-semibold text-foreground/80"
                : "font-medium text-muted-foreground",
          )}
        >
          {props.icon}
          <span className={cn("min-w-0 truncate", props.level === "folder" && "-skew-x-6")}>
            {props.label}
          </span>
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
      {props.open ? (
        <ul
          className={cn("flex flex-col gap-px pt-px pb-2", props.tint && "ml-4 border-l pl-1")}
          style={props.tint ? { borderColor: `${props.tint}55` } : undefined}
        >
          {props.children}
        </ul>
      ) : null}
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
  /** `project` is the app folder the new chat should start in; `section` files it there. */
  onNewThread: (
    group: ThreadGroup,
    project?: { environmentId: EnvironmentId; projectId: ProjectId },
    section?: string,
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
  const { environments } = useEnvironments();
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

  // Earlier chats of a series sit under the latest one, unless they still want attention.
  const series = chatSeries([...props.threads, ...props.allSettledThreads]);
  const tucked = new Set(
    [...series.values()]
      .flat()
      .filter(
        (thread) =>
          !isThreadWorking(thread) &&
          !thread.hasPendingApprovals &&
          !thread.hasPendingUserInput &&
          thread.pinnedAt == null,
      )
      .map((thread) => thread.id),
  );
  const untucked = (chats: ReadonlyArray<EnvironmentThreadShell>) =>
    chats.filter((thread) => !tucked.has(thread.id));
  const [openSeries, setOpenSeries] = useState<ReadonlySet<string>>(new Set());

  const working = props.threads.filter(isThreadWorking);
  const idle = props.threads.filter((thread) => !isThreadWorking(thread));

  // `siblings` is a folder's chats; the Working and Settled shelves pass none and keep their order.
  const row = (
    thread: EnvironmentThreadShell,
    depth = 0,
    siblings?: ReadonlyArray<string>,
  ): ReactNode => {
    const ref = scopeThreadRef(thread.environmentId, thread.id);
    const key = scopedThreadKey(ref);
    const local = thread.environmentId === primaryEnvironmentId;
    const openMenu = (event: ReactMouseEvent) => {
      event.preventDefault();
      props.onContextMenu(ref, { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
    };
    if (renaming === key) {
      return (
        <li key={key} className="list-none" style={{ paddingLeft: `${depth * 14}px` }}>
          <NameInput
            label={gt`Chat name`}
            initial={thread.title}
            onDone={(title) => renameChat(thread, title)}
          />
        </li>
      );
    }
    const older = series.get(thread.id)?.filter((other) => tucked.has(other.id)) ?? [];
    const open =
      openSeries.has(thread.id) ||
      older.some(
        (other) =>
          scopedThreadKey(scopeThreadRef(other.environmentId, other.id)) === props.routeThreadKey,
      );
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
          onDoubleClick={() => setRenaming(key)}
          onKeyDown={(event) => handleRowKey(event, key)}
          onContextMenu={openMenu}
          className={cn(
            "group/chat flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-sm font-medium transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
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
          <span className="flex min-w-0 flex-1 items-center gap-1">
            <span className="truncate">{thread.title}</span>
            {older.length > 0 ? (
              <span
                role="button"
                tabIndex={-1}
                aria-label={gt`Earlier chats`}
                aria-expanded={open}
                className="shrink-0 rounded p-0.5 opacity-35 hover:opacity-100"
                onClick={(event) => {
                  event.stopPropagation();
                  setOpenSeries((current) => {
                    const next = new Set(current);
                    if (!next.delete(thread.id)) next.add(thread.id);
                    return next;
                  });
                }}
                onDoubleClick={(event) => event.stopPropagation()}
              >
                <ChevronRightIcon
                  aria-hidden
                  className={cn("size-3 transition-transform", open && "rotate-90")}
                />
              </span>
            ) : null}
          </span>
          <RowStatus thread={thread} onContinue={() => void continueInNewChat(thread)} />
          {local ? null : (
            <CloudIcon
              role="img"
              aria-label={gt`Cloud or remote`}
              className="size-3.5 shrink-0 text-muted-foreground/60"
            />
          )}
        </button>
        {open && older.length > 0 ? (
          <ul className="flex flex-col gap-px pt-px">{older.map((other) => row(other, 1))}</ul>
        ) : null}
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
      const { [`${groupId}/${from}`]: moved, ...looks } = current.looks ?? {};
      return {
        ...current,
        looks: moved ? { ...looks, [`${groupId}/${name}`]: moved } : looks,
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
      checked?: boolean;
      children?: ReadonlyArray<{ id: T; label: string; checked?: boolean }>;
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
  const updateMetadata = useAtomCommand(threadEnvironment.updateMetadata);
  const [renaming, setRenaming] = useState<string | null>(null);
  const renameChat = (thread: EnvironmentThreadShell, title: string | null) => {
    setRenaming(null);
    if (!title || title === thread.title) return;
    setFolders((current) => ({
      ...current,
      renamed: [...new Set([...(current.renamed ?? []), thread.id as string])],
    }));
    void updateMetadata({
      environmentId: thread.environmentId,
      input: { threadId: thread.id, title },
    });
  };
  const rows = (chats: ReadonlyArray<EnvironmentThreadShell>) => {
    const byKey = new Map(
      untucked(chats).map((thread) => [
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
  type Folder = {
    project: { environmentId: EnvironmentId; projectId: ProjectId } | undefined;
    path: string | undefined;
    cloud: boolean;
    chats: EnvironmentThreadShell[];
  };
  const chatsOf = (group: ThreadGroup) =>
    filed
      .filter((thread) => thread.group?.id === group.id)
      .toSorted((a, b) => recency(b) - recency(a));
  // Inside a project: one folder per environment (app or cloud), beside the sections made by hand.
  const foldersOf = (group: ThreadGroup) => {
    const apps = new Map<string, Folder>();
    const custom = folders.custom[group.id] ?? [];
    for (const name of custom) {
      apps.set(name, { project: undefined, path: undefined, cloud: false, chats: [] });
    }
    const loose: EnvironmentThreadShell[] = [];
    for (const thread of chatsOf(group)) {
      const own = projects.filter((candidate) => candidate.environmentId === thread.environmentId);
      const moved =
        folders.filedIn[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))];
      const cloud = thread.environmentId !== primaryEnvironmentId;
      const project =
        moved !== undefined
          ? own.find((other) => other.title === moved)
          : cloud
            ? own.find((other) => other.id === thread.projectId)
            : appOfChat(thread, own);
      const name =
        moved ??
        (cloud
          ? environments.find((entry) => entry.environmentId === thread.environmentId)?.label
          : project?.title);
      if (!name || name === group.name) {
        loose.push(thread);
        continue;
      }
      const entry = apps.get(name) ?? { project: undefined, path: undefined, cloud, chats: [] };
      if (project && !entry.project) {
        entry.project = { environmentId: project.environmentId, projectId: project.id };
        entry.path = project.workspaceRoot;
      }
      entry.chats.push(thread);
      apps.set(name, entry);
    }
    // A project whose chats all sit in one environment is that environment: no extra folder.
    const [first, ...others] = apps;
    const only =
      first && others.length === 0 && loose.length === 0 && !custom.includes(first[0])
        ? first[1]
        : undefined;
    return { apps, custom, loose, only };
  };

  const revealItems = (path: string | undefined) =>
    path
      ? [
          { id: "reveal", label: gt`Show in Finder`, separatorBefore: true },
          { id: "path", label: gt`Copy path` },
        ]
      : [];
  const pickPath = (picked: string | null, folder: Folder | undefined) => {
    if (!folder?.path || !folder.project) return;
    if (picked === "path") copy(folder.path);
    else if (picked === "reveal") {
      void openInEditor({
        environmentId: folder.project.environmentId,
        input: { cwd: folder.path, editor: "file-manager" },
      });
    }
  };
  const newChatIn = (group: ThreadGroup, name: string, folder: Folder) =>
    props.onNewThread(
      group,
      folder.project,
      (folders.custom[group.id] ?? []).includes(name) ? name : undefined,
    );

  const folderLook = (group: ThreadGroup, name: string, folder: Folder) => {
    const own = folders.looks?.[`${group.id}/${name}`];
    const custom = (folders.custom[group.id] ?? []).includes(name);
    const project = projectLook(group.name, folders.looks?.[group.id]);
    return {
      color: own?.color ?? project.color,
      icon: own?.icon ?? (folder.cloud ? "cloud" : custom ? "layers" : "folder"),
    };
  };

  const folderMenu = async (
    group: ThreadGroup,
    name: string,
    folder: Folder,
    position: { x: number; y: number },
  ) => {
    const isCustom = (folders.custom[group.id] ?? []).includes(name);
    const picked = await showMenu(
      [
        { id: "new", label: gt`New chat` },
        { id: "look", label: gt`Customise…` },
        ...revealItems(folder.path),
        { id: "name", label: gt`Copy name`, separatorBefore: !folder.path },
        ...(isCustom
          ? [
              { id: "rename", label: gt`Rename section`, separatorBefore: true },
              { id: "remove", label: gt`Remove section` },
            ]
          : []),
        {
          id: "archive",
          label: gt`Archive all chats`,
          separatorBefore: true,
          destructive: true,
          disabled: folder.chats.length === 0,
        },
      ],
      position,
    );
    if (picked === "new") newChatIn(group, name, folder);
    else if (picked === "look") {
      const key = `${group.id}/${name}`;
      setCustomizing({ key, name, project: false, ...folderLook(group, name, folder) });
    } else if (picked === "name") copy(name);
    else if (picked === "rename") setNaming({ groupId: group.id, from: name });
    else if (picked === "remove") removeFolder(group.id, name);
    else if (picked === "archive") props.onArchiveChats(keysOf(folder.chats));
    else pickPath(picked, folder);
  };

  const groupContents = (group: ThreadGroup, tint: string) => {
    const { apps, custom, loose, only } = foldersOf(group);
    const naming_ = naming?.groupId === group.id ? naming : null;
    if (only && !naming_) return rows(only.chats);
    return (
      <>
        {naming_ && naming_.from === null ? (
          <li className="list-none pl-2">
            <NameInput initial="" onDone={nameFolder} />
          </li>
        ) : null}
        {[...apps].map(([name, folder]) => {
          const id = `${group.id}/${name}`;
          if (naming_?.from === name) {
            return (
              <li key={id} className="list-none pl-2">
                <NameInput initial={name} onDone={nameFolder} />
              </li>
            );
          }
          const look = folderLook(group, name, folder);
          return (
            <Section
              key={id}
              level="folder"
              tint={tint}
              icon={
                <ProjectGlyph
                  name={look.icon}
                  aria-hidden
                  className="size-3.5 shrink-0 opacity-90"
                  style={{ color: look.color }}
                />
              }
              label={name}
              {...(custom.includes(name)
                ? { onRename: () => setNaming({ groupId: group.id, from: name }) }
                : {})}
              open={expanded.includes(id)}
              onToggle={() => toggle(id)}
              onMenu={(position) => void folderMenu(group, name, folder, position)}
              onDropChat={(key) => fileChats(group, name, key)}
              action={newChatButton(name, () => newChatIn(group, name, folder))}
            >
              {rows(folder.chats)}
            </Section>
          );
        })}
        {rows(loose)}
      </>
    );
  };

  const setLook = (key: string, look: { color?: string; icon?: string; name?: string }) =>
    setFolders((current) => ({
      ...current,
      looks: { ...current.looks, [key]: { ...current.looks?.[key], ...look } },
    }));
  // A project is keyed by its group id, a folder inside it by group id and folder name.
  const [customizing, setCustomizing] = useState<{
    key: string;
    name: string;
    color: string;
    icon: string;
    project: boolean;
  } | null>(null);
  const customizeDialog = () => {
    if (!customizing) return null;
    const { key, name, project } = customizing;
    const picked = folders.looks?.[key];
    const base = projectLook(name, { color: customizing.color, icon: customizing.icon });
    const look = projectLook(name, {
      color: picked?.color ?? base.color,
      icon: picked?.icon ?? base.icon,
    });
    return (
      <CustomizeDialog
        title={(project ? picked?.name : undefined) ?? name}
        color={look.color}
        icon={look.icon}
        {...(project ? { onName: (next: string) => setLook(key, { name: next }) } : {})}
        onPick={(next) => setLook(key, next)}
        onReset={() => {
          setFolders((current) => {
            const { [key]: _, ...looks } = current.looks ?? {};
            return { ...current, looks };
          });
          if (project) setCustomizing({ key, name, project, ...projectLook(name) });
        }}
        onClose={() => setCustomizing(null)}
      />
    );
  };

  const groupMenu = async (group: ThreadGroup, position: { x: number; y: number }) => {
    const chats = chatsOf(group);
    const { only } = foldersOf(group);
    const look = projectLook(group.name, folders.looks?.[group.id]);
    const picked = await showMenu<string>(
      [
        { id: "new", label: gt`New chat` },
        { id: "folder", label: gt`New section` },
        { id: "look", label: gt`Customise…`, separatorBefore: true },
        ...revealItems(only?.path),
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
    if (picked === "new") props.onNewThread(group, only?.project);
    else if (picked === "folder") {
      setExpanded((ids) => (ids.includes(group.id) ? ids : [...ids, group.id]));
      setNaming({ groupId: group.id, from: null });
    } else if (picked === "look") {
      setCustomizing({ key: group.id, name: group.name, project: true, ...look });
    } else if (picked === "collapse") {
      setExpanded((ids) => ids.filter((id) => !id.startsWith(`${group.id}/`)));
    } else if (picked === "name") copy(group.name);
    else if (picked === "archive") props.onArchiveChats(keysOf(chats));
    else pickPath(picked, only);
  };

  const settledShown =
    props.settledCount - props.allSettledThreads.filter((thread) => tucked.has(thread.id)).length;

  return (
    <ul data-chat-list className="flex flex-1 flex-col gap-0.5">
      {[...groups.values()].map((group) => {
        const look = projectLook(group.name, folders.looks?.[group.id]);
        const tint = look.color;
        const name = folders.looks?.[group.id]?.name ?? group.name;
        if (renaming === group.id) {
          return (
            <li key={group.id} className="list-none">
              <NameInput
                label={gt`Project name`}
                initial={name}
                onDone={(next) => {
                  setRenaming(null);
                  if (next) setLook(group.id, { name: next });
                }}
              />
            </li>
          );
        }
        return (
          <Section
            key={group.id}
            onRename={() => setRenaming(group.id)}
            level="project"
            tint={tint}
            icon={
              <ProjectGlyph
                name={look.icon}
                aria-hidden
                className="size-4 shrink-0"
                style={{ color: tint }}
              />
            }
            label={name}
            open={expanded.includes(group.id)}
            onToggle={() => toggle(group.id)}
            onMenu={(position) => void groupMenu(group, position)}
            onDropChat={(key) => fileChats(group, null, key)}
            action={newChatButton(group.name, () =>
              props.onNewThread(group, foldersOf(group).only?.project),
            )}
          >
            {expanded.includes(group.id) ? groupContents(group, tint) : null}
          </Section>
        );
      })}
      {rows(idle.filter((thread) => !thread.group))}
      <li aria-hidden className="min-h-2 flex-1 list-none" />
      {customizeDialog()}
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
      {settledShown > 0 ? (
        <Section
          label={gt`Settled`}
          count={settledShown}
          open={props.settledExpanded}
          onToggle={props.onToggleSettled}
        >
          {untucked(props.settledThreads).map((thread) => row(thread))}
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
