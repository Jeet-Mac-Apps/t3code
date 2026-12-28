import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { currentThreadGroup } from "@t3tools/client-runtime/state/thread-groups";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

import { readThreadVisits } from "../components/recentThreads/recentThreadVisitsStore";
import { getLocalStorageItem } from "../hooks/useLocalStorage";
import { CLAUDE_SIDEBAR_KEY, ClaudeSidebar } from "../hooks/useReloadClaudeSidebar";
import {
  readEnvironmentThreadGroupsEnabled,
  readProjects,
  readThreadShells,
} from "../state/entities";
import { groupOfProject } from "./groupOfProject";

/**
 * The group a draft's first send starts its thread in, under the group's current name: the one it
 * was opened for, else the one its folder belongs to. Undefined when neither exists or the machine
 * it sends to has Thread groups off.
 */
export function draftSendGroup(
  group: ThreadGroup | undefined,
  environmentId: EnvironmentId,
  projectId: ProjectId,
): ThreadGroup | undefined {
  if (!readEnvironmentThreadGroupsEnabled(environmentId)) return undefined;
  const threads = readThreadShells();
  if (group) return currentThreadGroup(group, threads);
  const projects = readProjects().filter((project) => project.environmentId === environmentId);
  const project = projects.find((candidate) => candidate.id === projectId);
  const fitting =
    project && !project.isScratch
      ? groupOfProject({
          project,
          projects,
          threads: threads.filter((thread) => thread.environmentId === environmentId),
          folders: getLocalStorageItem(CLAUDE_SIDEBAR_KEY, ClaudeSidebar)?.folders ?? [],
        })
      : undefined;
  if (fitting) return fitting;
  // Nothing fits this folder: the project of the chat looked at last.
  for (const key of readThreadVisits()) {
    const visited = threads.find(
      (thread) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === key,
    );
    if (visited?.group && visited.environmentId === environmentId) return visited.group;
  }
  return undefined;
}
