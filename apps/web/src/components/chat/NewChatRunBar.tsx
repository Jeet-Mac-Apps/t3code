import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { CheckIcon, ChevronDownIcon, CloudIcon, FolderIcon, PlusIcon } from "lucide-react";

import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { moveDraftToProject } from "~/lib/moveDraftToProject";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { openCommandPalette } from "~/commandPaletteBus";
import { claudeCloudEnvironments } from "~/state/agentSessions";
import { useEnvironmentQuery } from "~/state/query";
import { useProjects } from "~/state/entities";
import type { EnvironmentOption } from "../BranchToolbar.logic";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { Button } from "../ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";

/** A home directory itself, which gives a chat the whole machine. */
const HOME_ROOT = /^\/(Users|home)\/[^/]+\/?$/;

export function NewChatRunBar({
  draftId,
  projectRef,
  environmentId,
  environments,
  onEnvironmentChange,
  onStartInCloud,
  remoteControlSlot,
}: {
  draftId: DraftId;
  projectRef: ScopedProjectRef;
  environmentId: EnvironmentId;
  environments: readonly EnvironmentOption[];
  onEnvironmentChange: ((environmentId: EnvironmentId) => void) | undefined;
  onStartInCloud: ((prompt: string, cloudEnvironmentId?: string) => void) | undefined;
  /** The composer draws the Remote Control switch here; it owns the model options. */
  remoteControlSlot: (element: HTMLSpanElement | null) => void;
}) {
  const gt = useGT();
  const projects = useProjects();
  const cloud = useEnvironmentQuery(
    onStartInCloud ? claudeCloudEnvironments({ environmentId, input: {} }) : null,
  );
  const cloudEnvironments = cloud.data?.environments ?? [];
  const startInCloud = (cloudEnvironmentId?: string) =>
    onStartInCloud?.(
      useComposerDraftStore.getState().getComposerDraft(draftId)?.prompt.trim() ?? "",
      cloudEnvironmentId,
    );
  const openProjectDraft = useNewThreadHandler();
  // A boolean, so typing does not re-render the bar.
  const hasPrompt = useComposerDraftStore(
    (s) => (s.getComposerDraft(draftId)?.prompt.trim() ?? "") !== "",
  );
  const current = environments.find((entry) => entry.environmentId === environmentId);
  const currentLabel = !current || current.isPrimary ? gt`Local` : current.label;
  const folders = projects.filter(
    (project) => project.environmentId === environmentId && !project.isScratch,
  );
  const folderLabel = (project: (typeof folders)[number]) =>
    HOME_ROOT.test(project.workspaceRoot) ? gt`Whole Mac` : project.title;

  const choose = async (project: (typeof folders)[number]) => {
    // A draft with content moves; an empty one stays with its project, so open the folder's own.
    if (!moveDraftToProject(draftId, project)) {
      await openProjectDraft(scopeProjectRef(project.environmentId, project.id));
    }
  };

  return (
    <div className="pointer-events-auto mt-4 flex h-8 items-center justify-center gap-5 text-sm">
      <Menu>
        <MenuTrigger render={<Button size="sm" variant="ghost-muted" />}>
          <EnvironmentMachineIcon kind={current?.machine ?? "desktop"} className="size-3.5" />
          {currentLabel}
          <ChevronDownIcon className="size-3.5 opacity-60" />
        </MenuTrigger>
        <MenuPopup className="min-w-60" align="center">
          <MenuGroup>
            <MenuGroupLabel>{gt`Runs on`}</MenuGroupLabel>
            {environments.length === 0 ? (
              <MenuItem>
                <EnvironmentMachineIcon kind="desktop" />
                {gt`Local`}
                <CheckIcon className="ms-auto" />
              </MenuItem>
            ) : (
              environments.map((entry) => (
                <MenuItem
                  key={entry.environmentId}
                  disabled={!onEnvironmentChange && entry.environmentId !== environmentId}
                  onClick={() => onEnvironmentChange?.(entry.environmentId)}
                >
                  <EnvironmentMachineIcon kind={entry.machine} />
                  {entry.isPrimary ? gt`Local` : entry.label}
                  {entry.environmentId === environmentId ? <CheckIcon className="ms-auto" /> : null}
                </MenuItem>
              ))
            )}
          </MenuGroup>
          {onStartInCloud ? (
            <>
              <MenuSeparator />
              <MenuGroup>
                <MenuGroupLabel>
                  {hasPrompt ? gt`Cloud` : gt`Cloud: type your task first`}
                </MenuGroupLabel>
                {cloudEnvironments.length === 0 ? (
                  <MenuItem disabled={!hasPrompt} onClick={() => startInCloud()}>
                    <CloudIcon />
                    {gt`Send to Cloud`}
                  </MenuItem>
                ) : (
                  cloudEnvironments.map((entry) => (
                    <MenuItem
                      key={entry.id}
                      disabled={!hasPrompt}
                      onClick={() => startInCloud(entry.id)}
                    >
                      <CloudIcon />
                      {entry.name}
                    </MenuItem>
                  ))
                )}
              </MenuGroup>
            </>
          ) : null}
          <MenuSeparator />
          <MenuGroup>
            <MenuGroupLabel>{gt`Folder`}</MenuGroupLabel>
            {folders
              .toSorted(
                (x, y) =>
                  Number(HOME_ROOT.test(y.workspaceRoot)) - Number(HOME_ROOT.test(x.workspaceRoot)),
              )
              .map((project) => (
                <MenuItem key={project.id} onClick={() => void choose(project)}>
                  <FolderIcon />
                  {folderLabel(project)}
                  {project.id === projectRef.projectId ? <CheckIcon className="ms-auto" /> : null}
                </MenuItem>
              ))}
            <MenuItem onClick={() => openCommandPalette({ open: "add-project", draftId })}>
              <PlusIcon />
              {gt`Choose folder…`}
            </MenuItem>
          </MenuGroup>
        </MenuPopup>
      </Menu>
      <span ref={remoteControlSlot} className="contents" />
    </div>
  );
}
