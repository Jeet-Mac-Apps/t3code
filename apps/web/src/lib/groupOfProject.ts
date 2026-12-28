import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

interface Folder {
  readonly id: string;
  readonly title: string;
  readonly workspaceRoot: string;
}

/**
 * The sidebar group a new chat in this folder belongs to: the group named after the folder, else
 * the one holding most of the folder's grouped chats, else the same for the folder around it.
 * Undefined when nothing clearly fits, as in the home folder.
 */
export function groupOfProject(input: {
  readonly project: Folder;
  /** Projects and chats on the same machine as `project`. */
  readonly projects: ReadonlyArray<Folder>;
  readonly threads: ReadonlyArray<{
    readonly projectId: string;
    readonly group?: ThreadGroup | null | undefined;
  }>;
  /** Groups that may hold no chats yet. */
  readonly folders: ReadonlyArray<ThreadGroup>;
}): ThreadGroup | undefined {
  const groups = new Map(input.folders.map((group) => [group.id, group]));
  const counts = new Map<string, Map<string, number>>();
  for (const { projectId, group } of input.threads) {
    if (!group) continue;
    groups.set(group.id, group);
    const count = counts.get(projectId) ?? new Map<string, number>();
    counts.set(projectId, count.set(group.id, (count.get(group.id) ?? 0) + 1));
  }
  const around = input.projects
    .filter((other) => input.project.workspaceRoot.startsWith(`${other.workspaceRoot}/`))
    .toSorted((a, b) => b.workspaceRoot.length - a.workspaceRoot.length);
  for (const folder of [input.project, ...around]) {
    const name = folder.title.toLowerCase();
    const named = [...groups.values()].find((group) => group.name.toLowerCase() === name);
    if (named) return named;
    const count = [...(counts.get(folder.id) ?? [])];
    const total = count.reduce((sum, [, chats]) => sum + chats, 0);
    const most = count.find(([, chats]) => chats * 2 > total);
    if (most) return groups.get(most[0]);
  }
  return undefined;
}
