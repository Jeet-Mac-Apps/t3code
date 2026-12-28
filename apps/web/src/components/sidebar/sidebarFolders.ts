import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";

export const SIDEBAR_FOLDERS_KEY = "t3code:sidebar-folders";
export const SidebarFolders = Schema.Struct({
  /** Folders made by hand, per group id. */
  custom: Schema.Record(Schema.String, Schema.Array(Schema.String)),
  /** Chats dragged somewhere: thread key to folder name, "" for the group itself. */
  filedIn: Schema.Record(Schema.String, Schema.String),
  /** Thread ids whose group was picked here, so the Claude mirror leaves it alone. */
  moved: Schema.Array(Schema.String),
});
export const NO_SIDEBAR_FOLDERS: typeof SidebarFolders.Type = {
  custom: {},
  filedIn: {},
  moved: [],
};

export const useSidebarFolders = () =>
  useLocalStorage(SIDEBAR_FOLDERS_KEY, NO_SIDEBAR_FOLDERS, SidebarFolders);
