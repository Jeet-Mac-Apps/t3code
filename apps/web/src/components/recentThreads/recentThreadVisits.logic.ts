export const RECENT_THREAD_LIMIT = 10;
export const FREQUENT_THREAD_LIMIT = 5;

interface RecentThreadFillCandidate {
  readonly key: string;
  readonly recentUse: number;
}

/** Visits come first and are never cut; fill candidates top the list up to the limit. */
export function recentThreadList(
  visits: readonly string[],
  visibleKeys: ReadonlySet<string>,
  fill: readonly RecentThreadFillCandidate[] | (() => readonly RecentThreadFillCandidate[]),
): { readonly keys: readonly string[]; readonly ownCount: number } {
  const keys = visits.filter((key) => visibleKeys.has(key)).slice(0, RECENT_THREAD_LIMIT);
  const ownCount = keys.length;
  if (ownCount >= RECENT_THREAD_LIMIT) return { keys, ownCount };
  const candidates = typeof fill === "function" ? fill() : fill;
  const seen = new Set(keys);
  for (const candidate of candidates.toSorted((a, b) => b.recentUse - a.recentUse)) {
    if (keys.length >= RECENT_THREAD_LIMIT) break;
    if (seen.has(candidate.key) || !visibleKeys.has(candidate.key)) continue;
    seen.add(candidate.key);
    keys.push(candidate.key);
  }
  return { keys, ownCount };
}

/** Often-opened threads not already among the recent ones, listed below them. */
export function frequentThreadList(
  frequent: readonly string[],
  recent: readonly string[],
  visibleKeys: ReadonlySet<string>,
): string[] {
  const listed = new Set(recent);
  return frequent
    .filter((key) => visibleKeys.has(key) && !listed.has(key))
    .slice(0, FREQUENT_THREAD_LIMIT);
}
