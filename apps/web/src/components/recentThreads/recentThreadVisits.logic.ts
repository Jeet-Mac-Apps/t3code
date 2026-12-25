export const RECENT_THREAD_LIMIT = 10;
export const FREQUENT_THREAD_LIMIT = 5;

/** The threads visited since the app was opened, and nothing older. */
export function recentThreadList(
  visits: readonly string[],
  visibleKeys: ReadonlySet<string>,
): string[] {
  return visits.filter((key) => visibleKeys.has(key)).slice(0, RECENT_THREAD_LIMIT);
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
