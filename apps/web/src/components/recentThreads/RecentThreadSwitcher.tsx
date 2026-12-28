import { RegistryContext } from "@effect/atom-react";
import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { movedThreadCopyKeys } from "@t3tools/client-runtime/state/threads";
import { useRouter, type AnyRouter } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { Fragment, use, useId, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import {
  composerDraftHasUserContent,
  type DraftId,
  useComposerDraftStore,
} from "../../composerDraftStore";
import { resolveShortcutCommand } from "../../keybindings";
import { isEditableFocused } from "../../lib/editableFocus";
import { readPagePanelRef } from "../../state/pagePanel";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { registerCommands } from "../../shortcuts/dispatcher";
import { useQuietThreadShell } from "../../state/entities";
import { environmentThreadShells } from "../../state/threads";
import {
  buildThreadRouteParams,
  isThreadRoutePathname,
  resolveThreadRouteRef,
  resolveThreadRouteTarget,
} from "../../threadRoutes";
import { ChatStatusMark, useChatStatus, useChatStatusLabel } from "../sidebar/ChatStatusMark";
import { threadShortcutContext } from "../Sidebar.logic";
import { CommandListHeading, CommandOverlayPopup } from "../ui/command";
import {
  openSwitcher,
  switcherKeyEvent,
  tapTarget,
  updateSwitcher,
  type SwitcherEvent,
  type SwitcherOpen,
  type SwitcherResult,
} from "./recentThreadSwitcher.logic";
import { frequentThreadList, recentThreadList } from "./recentThreadVisits.logic";
import {
  readFrequentThreads,
  readThreadVisits,
  recordThreadVisit,
  setRecentThreadSwitcherOpen,
} from "./recentThreadVisitsStore";

const SHOW_DELAY_MS = 200;

interface SwitcherView {
  readonly open: SwitcherOpen;
  // Read once, when the switcher opens.
  readonly now: string;
  /** Where the frequently opened threads start. */
  readonly frequentFrom: number;
}

type Dispatch = (event: SwitcherEvent) => void;

const threadKeyOf = (thread: Pick<EnvironmentThreadShell, "environmentId" | "id">) =>
  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));

// Closed popups can stay mounted, so only open ones count.
const MODAL_SELECTOR =
  '[data-slot="dialog-popup"][data-open],[data-slot="media-dialog-popup"][data-open],[data-slot="alert-dialog-popup"][data-open],[data-slot="sheet-popup"][data-open]';

// Window listeners added after the dispatcher's, such as the chat's while the terminal is
// focused, act on handled keys too.
function takeEvent(event: KeyboardEvent) {
  event.preventDefault();
  event.stopImmediatePropagation();
}

/** Unsent chats that hold something, by the key their thread will have. */
function readDrafts() {
  const store = useComposerDraftStore.getState();
  return new Map(
    Object.entries(store.draftThreadsByThreadKey).flatMap(([id, session]) => {
      const draftId = id as DraftId;
      const draft = store.getComposerDraft(draftId);
      if (session.promotedTo != null || !composerDraftHasUserContent(draft)) return [];
      const key = scopedThreadKey(scopeThreadRef(session.environmentId, session.threadId));
      const title = draft?.prompt.trim().split("\n")[0] ?? "";
      return [[key, { draftId, title }] as const];
    }),
  );
}

function createRecentThreadSwitcher(router: AnyRouter, registry: AtomRegistry.AtomRegistry) {
  let view: SwitcherView | null = null;
  let showTimer: ReturnType<typeof setTimeout> | null = null;
  let releaseKeys: (() => void) | null = null;
  let stop: (() => void) | null = null;
  const listeners = new Set<() => void>();

  // Persisted, non-archived, non-hidden, non-moved threads (includes subagents opened in main view).
  const openableThreadKeys = () => {
    const active = registry
      .get(environmentThreadShells.visibleThreadShellsAtom)
      .filter((t) => t.archivedAt === null);
    const moved = movedThreadCopyKeys(active);
    return new Set([
      ...active
        .filter((t) => !moved.has(threadKey(scopeThreadRef(t.environmentId, t.id))))
        .map(threadKeyOf),
      ...readDrafts().keys(),
    ]);
  };

  const routeThreadRef = () => resolveThreadRouteRef(router.state.matches.at(-1)?.params ?? {});
  const readShortcutContext = () =>
    threadShortcutContext(routeThreadRef() ?? readPagePanelRef(router.state.location.pathname));

  const navigateTo = (key: string) => {
    const draft = readDrafts().get(key);
    if (draft) {
      void router.navigate({ to: "/draft/$draftId", params: { draftId: draft.draftId } });
      return;
    }
    const ref = parseScopedThreadKey(key);
    if (ref === null) return;
    void router.navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
  };

  const apply = (
    result: SwitcherResult,
    now = view?.now ?? "",
    frequentFrom = view?.frequentFrom ?? 0,
  ) => {
    view = result.state === null ? null : { open: result.state, now, frequentFrom };
    setRecentThreadSwitcherOpen(view !== null);
    for (const listener of listeners) listener();
    if (view === null) {
      clearTimeout(showTimer ?? undefined);
      showTimer = null;
      releaseKeys?.();
      releaseKeys = null;
    }
    // A thread archived or deleted while the list was open is not opened.
    if (result.switchTo !== null && openableThreadKeys().has(result.switchTo))
      navigateTo(result.switchTo);
  };

  const dispatch: Dispatch = (event) => {
    if (view !== null) apply(updateSwitcher(view.open, event));
  };

  const readList = (backwards: boolean) => {
    const openable = openableThreadKeys();
    const recent = recentThreadList(readThreadVisits(), openable);
    const listed = [...recent, ...frequentThreadList(readFrequentThreads(), recent, openable)];
    const drafts = readDrafts();
    const keys = [...listed, ...[...drafts.keys()].filter((key) => !listed.includes(key))];
    const ownCount = recent.length;
    // The first row is covered unless the window is on its thread. The latest location already
    // names a switch that has not resolved yet, so a quick second tap sees where the first went.
    const firstRef = keys[0] === undefined ? null : parseScopedThreadKey(keys[0]);
    const firstDraft = keys[0] === undefined ? undefined : drafts.get(keys[0]);
    const covered = firstDraft
      ? router.latestLocation.pathname !== `/draft/${firstDraft.draftId}`
      : firstRef === null || !isThreadRoutePathname(router.latestLocation.pathname, firstRef);
    return { keys, frequentFrom: recent.length, options: { backwards, covered, ownCount } };
  };

  const onKeyDown = (event: KeyboardEvent) => {
    takeEvent(event);
    const command = resolveShortcutCommand(event, registry.get(primaryServerKeybindingsAtom), {
      matchCommand: (candidate) =>
        candidate === "thread.recent.next" || candidate === "thread.recent.previous",
      readContext: () => ({
        ...readShortcutContext(),
        editableFocus: isEditableFocused(event.target),
      }),
    });
    const switcherEvent = switcherKeyEvent(event, command);
    if (switcherEvent !== null) dispatch(switcherEvent);
    return true;
  };

  const open = (event: KeyboardEvent, backwards: boolean) => {
    if (isCommandPaletteOpen() || document.querySelector(MODAL_SELECTOR) !== null) return false;
    takeEvent(event);
    const list = readList(backwards);
    // Only Ctrl is held for the list; any other binding switches at once.
    if (!event.ctrlKey) {
      const target = tapTarget(list.keys, list.options);
      if (target !== null) navigateTo(target);
      return;
    }
    apply(openSwitcher(list.keys, list.options), new Date().toISOString(), list.frequentFrom);
    if (view === null) return;
    // Capture scopes run newest first, so this one beats any a component (the composer's stash)
    // registered since mount.
    releaseKeys = registerCommands({}, { capture: true, onKeyDown });
    showTimer = setTimeout(() => dispatch({ type: "show" }), SHOW_DELAY_MS);
  };

  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === "Control") dispatch({ type: "commit" });
  };
  const onBlur = () => dispatch({ type: "cancel" });
  // Once shown, the list's own backdrop takes outside presses.
  const onPointerDown = () => {
    if (view !== null && !view.open.shown) dispatch({ type: "cancel" });
  };
  const recordVisit = (params: Parameters<typeof resolveThreadRouteTarget>[0]) => {
    const target = resolveThreadRouteTarget(params);
    if (target?.kind === "server") recordThreadVisit(scopedThreadKey(target.threadRef));
    else if (target?.kind === "draft") {
      const session = useComposerDraftStore.getState().getDraftSession(target.draftId);
      if (session) {
        const ref = scopeThreadRef(session.environmentId, session.threadId);
        recordThreadVisit(scopedThreadKey(ref));
      }
    }
  };

  const start = () => {
    recordVisit(router.state.matches.at(-1)?.params ?? {});
    const disposers = [
      // onBeforeLoad counts a visit before its route resolves and still fires after redirects like /settings.
      router.subscribe("onBeforeLoad", ({ toLocation }) =>
        recordVisit(router.matchRoutes(toLocation).at(-1)?.params ?? {}),
      ),
      registerCommands(
        {
          "thread.recent.next": (event) => open(event, false),
          "thread.recent.previous": (event) => open(event, true),
        },
        {
          capture: true,
          context: readShortcutContext,
          keybindings: () => registry.get(primaryServerKeybindingsAtom),
        },
      ),
    ];
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      for (const dispose of disposers) dispose();
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pointerdown", onPointerDown, true);
      onBlur();
    };
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1) stop = start();
    return () => {
      listeners.delete(listener);
      if (listeners.size > 0) return;
      stop?.();
      stop = null;
    };
  };

  return { subscribe, getSnapshot: () => view, dispatch };
}

/** With a Ctrl shortcut, a tap switches threads and a hold shows the list. */
export function RecentThreadSwitcher() {
  const router = useRouter();
  const registry = use(RegistryContext);
  const [liveRegion, setLiveRegion] = useState<HTMLElement | null>(null);
  const [switcher] = useState(() => createRecentThreadSwitcher(router, registry));
  const view = useSyncExternalStore(switcher.subscribe, switcher.getSnapshot, switcher.getSnapshot);

  return (
    <>
      {/* Focus stays where it was, so the highlighted row is read out here. Mounted while closed:
          screen readers often skip a live region that arrives already holding text. */}
      <div ref={setLiveRegion} aria-live="polite" aria-atomic="true" className="sr-only" />
      {view?.open.shown ? (
        <RecentThreadList view={view} liveRegion={liveRegion} dispatch={switcher.dispatch} />
      ) : null}
    </>
  );
}

const scrollIntoView = (node: HTMLElement | null) => node?.scrollIntoView({ block: "nearest" });

function RecentThreadList(props: {
  readonly view: SwitcherView;
  readonly liveRegion: HTMLElement | null;
  readonly dispatch: Dispatch;
}) {
  const { open } = props.view;
  const headingId = useId();

  return (
    <div
      className="fixed inset-0 z-[130] [-webkit-app-region:no-drag]"
      onPointerDown={(event) => {
        event.preventDefault();
        props.dispatch({ type: "cancel" });
      }}
    >
      {/* Pressing on the list keeps focus where it was. */}
      <CommandOverlayPopup
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <div className="flex min-h-0 flex-col p-3">
          <CommandListHeading id={headingId}>
            <T>Recent threads</T>
          </CommandListHeading>
          <div
            role="listbox"
            aria-labelledby={headingId}
            className="flex min-h-0 flex-col gap-1 overflow-y-auto overscroll-contain"
          >
            {open.order.map((key, index) => (
              <Fragment key={key}>
                {index === props.view.frequentFrom ? (
                  <div role="presentation" className="px-3 pt-4 pb-1">
                    <span className="text-muted-foreground text-xs">
                      <T>Frequently opened</T>
                    </span>
                  </div>
                ) : null}
                <RecentThreadRow
                  threadKey={key}
                  index={index}
                  view={props.view}
                  liveRegion={props.liveRegion}
                  dispatch={props.dispatch}
                />
              </Fragment>
            ))}
          </div>
        </div>
      </CommandOverlayPopup>
    </div>
  );
}

function RecentThreadRow(props: {
  readonly threadKey: string;
  readonly index: number;
  readonly view: SwitcherView;
  readonly liveRegion: HTMLElement | null;
  readonly dispatch: Dispatch;
}) {
  const { threadKey, index, view, dispatch } = props;
  const thread = useQuietThreadShell(parseScopedThreadKey(threadKey));
  const status = useChatStatus(thread);
  const statusLabel = useChatStatusLabel(status);
  const gt = useGT();
  const draft = thread === null ? readDrafts().get(threadKey) : undefined;
  if (thread === null ? !draft : thread.archivedAt !== null) return null;
  const title = thread?.title ?? draft?.title ?? "";
  const current = index === 0 && !view.open.covered;
  const selected = index === view.open.highlight;
  const spoken = [
    title,
    statusLabel,
    current ? gt({ context: "the thread you are on now" })`current` : null,
    gt`${{ position: index + 1 }} of ${{ count: view.open.order.length }}`,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div
      ref={selected ? scrollIntoView : undefined}
      role="option"
      aria-selected={selected}
      aria-label={spoken}
      className="flex shrink-0 cursor-default select-none items-center gap-3 rounded-lg px-3 py-2.5 text-sm aria-selected:bg-accent aria-selected:text-accent-foreground"
      onClick={() => dispatch({ type: "choose", index })}
      // On macOS a primary click with Ctrl held, as the list is, is a context menu.
      onContextMenu={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        dispatch({ type: "choose", index });
      }}
    >
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {draft ? <span className="shrink-0 text-muted-foreground text-xs">{gt`Draft`}</span> : null}
      {status ? (
        <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs">
          {statusLabel}
          <ChatStatusMark status={status} />
        </span>
      ) : null}
      {selected && props.liveRegion ? createPortal(spoken, props.liveRegion) : null}
    </div>
  );
}
