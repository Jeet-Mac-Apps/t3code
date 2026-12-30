import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

import { appOfChat } from "../components/sidebar/appOfChat";
import {
  NO_SIDEBAR_FOLDERS,
  SIDEBAR_FOLDERS_KEY,
  SidebarFolders,
} from "../components/sidebar/sidebarFolders";
import { getLocalStorageItem } from "../hooks/useLocalStorage";
import { readProjects } from "../state/entities";

/** Where the sidebar shows a chat: its project's name there, and "project › folder". */
export function chatPlace(thread: EnvironmentThreadShell): { groupName?: string; place?: string } {
  if (!thread.group) return {};
  const saved = getLocalStorageItem(SIDEBAR_FOLDERS_KEY, SidebarFolders) ?? NO_SIDEBAR_FOLDERS;
  const groupName = saved.looks?.[thread.group.id]?.name ?? thread.group.name;
  const own = readProjects().filter((project) => project.environmentId === thread.environmentId);
  const folder =
    saved.filedIn[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))] ??
    appOfChat(thread, own)?.title;
  const inside = folder && folder !== thread.group.name ? ` › ${folder}` : "";
  return { groupName, place: `${groupName}${inside}` };
}
