import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useGT } from "gt-react";
import { CloudIcon, FolderIcon, SquarePenIcon } from "lucide-react";
import { useState } from "react";

import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { readThreadShells, useProjects } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { readThreadVisits } from "../recentThreads/recentThreadVisitsStore";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

const RECENT_PLACES = 5;

/** New chat where this one is; resting on it offers the places visited lately. */
export function NewChatButton(props: { projectRef: ScopedProjectRef; threadKey: string | null }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const handleNewThread = useNewThreadHandler();
  const projects = useProjects();
  const primaryEnvironmentId = usePrimaryEnvironmentId();

  const threads = new Map(
    readThreadShells().map((thread) => [
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      thread,
    ]),
  );
  const start = (projectRef: ScopedProjectRef, group: ThreadGroup | null | undefined) => {
    setOpen(false);
    void handleNewThread(projectRef, group ? { group } : undefined);
  };
  const places = () => {
    const found = new Map<
      string,
      {
        ref: ScopedProjectRef;
        group: ThreadGroup | null | undefined;
        label: string;
        cloud: boolean;
      }
    >();
    for (const key of readThreadVisits()) {
      const thread = threads.get(key);
      if (!thread) continue;
      const project = projects.find(
        (entry) => entry.environmentId === thread.environmentId && entry.id === thread.projectId,
      );
      if (!project) continue;
      const id = `${thread.environmentId}:${thread.projectId}:${thread.group?.id ?? ""}`;
      if (found.has(id)) continue;
      found.set(id, {
        ref: scopeProjectRef(thread.environmentId, thread.projectId),
        group: thread.group,
        label: [thread.group?.name, project.title].filter(Boolean).join(" · "),
        cloud: thread.environmentId !== primaryEnvironmentId,
      });
      if (found.size === RECENT_PLACES) break;
    }
    return [...found];
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        // A press starts the chat; only resting on the button shows the list.
        if (details.reason !== "trigger-press") setOpen(next);
      }}
    >
      <PopoverTrigger
        openOnHover
        delay={600}
        render={
          <Button
            variant="ghost-muted"
            size="icon-xs"
            className="-ms-2 me-1 shrink-0 [-webkit-app-region:no-drag]"
            aria-label={gt`New chat`}
            onClick={() =>
              start(
                props.projectRef,
                props.threadKey === null ? null : threads.get(props.threadKey)?.group,
              )
            }
          />
        }
      >
        <SquarePenIcon />
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="start">
        {open ? (
          <div className="flex w-56 flex-col gap-px">
            <p className="px-2 pb-1 text-muted-foreground text-xs">{gt`New chat in`}</p>
            {places().map(([id, place]) => {
              const Icon = place.cloud ? CloudIcon : FolderIcon;
              return (
                <button
                  key={id}
                  type="button"
                  className="flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
                  onClick={() => start(place.ref, place.group)}
                >
                  <Icon aria-hidden className="size-3.5 shrink-0 opacity-70" />
                  <span className="min-w-0 truncate">{place.label}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}
