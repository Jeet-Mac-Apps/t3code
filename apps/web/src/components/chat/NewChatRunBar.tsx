import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import { foldSearchText } from "@t3tools/shared/path";
import { useGT } from "gt-react";
import { CheckIcon, ChevronDownIcon, CloudIcon, FolderIcon, PlusIcon } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";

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
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "../ui/combobox";

interface Choice {
  readonly id: string;
  readonly section: string;
  readonly label: string;
  /** Also found by this text, such as a folder's path. */
  readonly path?: string;
  readonly icon: ReactNode;
  readonly checked?: boolean;
  readonly disabled?: boolean;
  readonly run: () => void;
}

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

  const runsOn = gt`Runs on`;
  const cloudSection = hasPrompt ? gt`Cloud` : gt`Cloud: type your task first`;
  const folder = gt`Folder`;
  const choices: Choice[] = [
    ...(environments.length === 0
      ? [
          {
            id: "local",
            section: runsOn,
            label: gt`Local`,
            icon: <EnvironmentMachineIcon kind="desktop" />,
            checked: true,
            run: () => undefined,
          },
        ]
      : environments.map((entry) => ({
          id: `environment:${entry.environmentId}`,
          section: runsOn,
          label: entry.isPrimary ? gt`Local` : entry.label,
          icon: <EnvironmentMachineIcon kind={entry.machine} />,
          checked: entry.environmentId === environmentId,
          disabled: !onEnvironmentChange && entry.environmentId !== environmentId,
          run: () => onEnvironmentChange?.(entry.environmentId),
        }))),
    ...(!onStartInCloud
      ? []
      : cloudEnvironments.length === 0
        ? [
            {
              id: "cloud",
              section: cloudSection,
              label: gt`Send to Cloud`,
              icon: <CloudIcon />,
              disabled: !hasPrompt,
              run: () => startInCloud(),
            },
          ]
        : cloudEnvironments.map((entry) => ({
            id: `cloud:${entry.id}`,
            section: cloudSection,
            label: entry.name,
            icon: <CloudIcon />,
            disabled: !hasPrompt,
            run: () => startInCloud(entry.id),
          }))),
    ...folders
      .toSorted(
        (x, y) => Number(HOME_ROOT.test(y.workspaceRoot)) - Number(HOME_ROOT.test(x.workspaceRoot)),
      )
      .map((project) => ({
        id: `folder:${project.id}`,
        section: folder,
        label: folderLabel(project),
        path: project.workspaceRoot,
        icon: <FolderIcon />,
        checked: project.id === projectRef.projectId,
        run: () => void choose(project),
      })),
    {
      id: "add-folder",
      section: folder,
      label: gt`Choose folder…`,
      icon: <PlusIcon />,
      run: () => openCommandPalette({ open: "add-project", draftId }),
    },
  ];
  const [query, setQuery] = useState("");
  const needle = foldSearchText(query.trim());
  const named = choices.filter((choice) => foldSearchText(choice.label).includes(needle));
  // Every folder shares the start of its path, so paths count only when no name matches.
  const matches =
    named.length > 0
      ? named
      : choices.filter((choice) => foldSearchText(choice.path ?? "").includes(needle));

  return (
    <div className="pointer-events-auto mt-4 flex h-8 items-center justify-center gap-5 text-sm">
      <Combobox
        items={choices.map((choice) => choice.id)}
        filteredItems={matches.map((choice) => choice.id)}
        autoHighlight
        itemToStringLabel={(id: string) => choices.find((choice) => choice.id === id)?.label ?? ""}
        onOpenChange={() => setQuery("")}
        value={null}
        onValueChange={(id: string | null) => choices.find((choice) => choice.id === id)?.run()}
      >
        <ComboboxTrigger
          render={<Button size="sm" variant="ghost-muted" />}
          aria-label={currentLabel}
        >
          <EnvironmentMachineIcon kind={current?.machine ?? "desktop"} className="size-3.5" />
          {currentLabel}
          <ChevronDownIcon className="size-3.5 opacity-60" />
        </ComboboxTrigger>
        <ComboboxPopup className="w-72" align="center">
          <ComboboxSearchInput
            aria-label={gt`Search`}
            placeholder={gt`Search`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <ComboboxEmpty>{gt`No matches found.`}</ComboboxEmpty>
          <ComboboxList>
            {matches.map((choice, index) => (
              <Fragment key={choice.id}>
                {choice.section === matches[index - 1]?.section ? null : (
                  <div
                    role="presentation"
                    className="px-2 pt-2 pb-1 font-medium text-muted-foreground text-xs"
                  >
                    {choice.section}
                  </div>
                )}
                <ComboboxItem value={choice.id} disabled={choice.disabled ?? false}>
                  {choice.icon}
                  <span className="min-w-0 truncate">{choice.label}</span>
                  {choice.checked ? <CheckIcon className="ms-auto" /> : null}
                </ComboboxItem>
              </Fragment>
            ))}
          </ComboboxList>
        </ComboboxPopup>
      </Combobox>
      <span ref={remoteControlSlot} className="contents" />
    </div>
  );
}
