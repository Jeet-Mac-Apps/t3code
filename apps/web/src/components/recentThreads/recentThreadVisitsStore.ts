/** Visits since the app was opened, most recent first. Open counts are kept across restarts. */
const STORAGE_KEY = "t3code:thread-visits";

function loadCounts(): Record<string, number> {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? "null")?.counts ?? {};
  } catch {
    // A damaged entry just starts the counts again.
    return {};
  }
}

let history: { visits: string[]; counts: Record<string, number> } = {
  visits: [],
  counts: loadCounts(),
};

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
  globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify({ counts: history.counts }));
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
