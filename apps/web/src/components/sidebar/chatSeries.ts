import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

/** "Sidebar polish 3" is chat 3 of "Sidebar polish". An unnumbered title is chat 0. */
function seriesOf(thread: EnvironmentThreadShell) {
  const [, base = "", number] = /^(.*?)(?:\s+(\d{1,2}))?$/.exec(thread.title.trim()) ?? [];
  return {
    base,
    number: number ? Number(number) : 0,
    key: `${thread.group?.id ?? thread.projectId}/${base.toLowerCase()}`,
  };
}

/** Maps each series' highest-numbered chat to the earlier ones, newest first. */
export function chatSeries(threads: ReadonlyArray<EnvironmentThreadShell>) {
  const series = new Map<string, EnvironmentThreadShell[]>();
  for (const thread of threads) {
    const { key } = seriesOf(thread);
    series.set(key, [...(series.get(key) ?? []), thread]);
  }
  const heads = new Map<string, EnvironmentThreadShell[]>();
  for (const chats of series.values()) {
    const [head, ...older] = chats.toSorted(
      (a, b) => seriesOf(b).number - seriesOf(a).number || b.createdAt.localeCompare(a.createdAt),
    );
    // Two chats that merely share a name are not a series: one of them has to be numbered.
    if (head && older.length > 0 && seriesOf(head).number > 0) heads.set(head.id, older);
  }
  return heads;
}

export function nextSeriesTitle(
  thread: EnvironmentThreadShell,
  threads: ReadonlyArray<EnvironmentThreadShell>,
) {
  const { base, key } = seriesOf(thread);
  const numbers = [thread, ...threads]
    .map(seriesOf)
    .filter((other) => other.key === key)
    .map((other) => other.number);
  return `${base} ${Math.max(...numbers) + 1}`;
}
