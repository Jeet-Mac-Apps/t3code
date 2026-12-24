/** Thread visits, most recent first, and how often each was opened. Kept across restarts. */
const STORAGE_KEY = "t3code:thread-visits";

function load(): { visits: string[]; counts: Record<string, number> } {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? "null");
    if (Array.isArray(saved?.visits)) return saved;
  } catch {
    // A damaged entry just starts the history again.
  }
  return { visits: [], counts: {} };
}

let history = load();

export function readThreadVisits(): readonly string[] {
  return history.visits;
}

export function readFrequentThreads(): readonly string[] {
  return Object.keys(history.counts).sort((a, b) => history.counts[b]! - history.counts[a]!);
}

export function recordThreadVisit(threadKey: string): void {
  if (history.visits[0] === threadKey) return;
  history = {
    visits: [threadKey, ...history.visits.filter((key) => key !== threadKey)].slice(0, 100),
    counts: { ...history.counts, [threadKey]: (history.counts[threadKey] ?? 0) + 1 },
  };
  globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(history));
}

let switcherOpen = false;
const switcherOpenListeners = new Set<() => void>();

export function isRecentThreadSwitcherOpen(): boolean {
  return switcherOpen;
}

export function setRecentThreadSwitcherOpen(open: boolean): void {
  if (open === switcherOpen) return;
  switcherOpen = open;
  for (const listener of switcherOpenListeners) listener();
}

export function subscribeToRecentThreadSwitcherOpen(listener: () => void): () => void {
  switcherOpenListeners.add(listener);
  return () => switcherOpenListeners.delete(listener);
}
