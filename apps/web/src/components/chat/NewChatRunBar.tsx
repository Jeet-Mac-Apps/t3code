import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  deriveLogicalProjectKeyFromSettings,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { foldSearchText } from "@t3tools/shared/path";
import { useGT } from "gt-react";
import { BoxIcon, CheckIcon, ChevronDownIcon, CloudIcon, FolderIcon, PlusIcon } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";

import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { moveDraftToProject } from "~/lib/moveDraftToProject";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { openCommandPalette } from "~/commandPaletteBus";
import { claudeCloudEnvironments } from "~/state/agentSessions";
import { useEnvironmentQuery } from "~/state/query";
import { useProjects, useVisibleThreadShells } from "~/state/entities";
import { getClientSettings } from "~/hooks/useSettings";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import {
  CLAUDE_SIDEBAR_KEY,
  ClaudeSidebar,
  NO_CLAUDE_SIDEBAR,
} from "~/hooks/useReloadClaudeSidebar";
import { draftSendGroup } from "~/lib/draftThreadGroup";
import { groupOfProject } from "~/lib/groupOfProject";
import { ProjectGlyph } from "../sidebar/glyphs";
import { projectLook } from "../sidebar/projectLooks";
import { useSidebarFolders } from "../sidebar/sidebarFolders";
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
  const [sidebarFolders] = useSidebarFolders();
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

  const [cloudPicked, setCloudPicked] = useState(false);
  const inCloud = cloudPicked && onStartInCloud !== undefined;
  const [claude] = useLocalStorage(CLAUDE_SIDEBAR_KEY, NO_CLAUDE_SIDEBAR, ClaudeSidebar);
  const threads = useVisibleThreadShells();
  const group = useComposerDraftStore((s) => s.getDraftSession(draftId)?.group);
  const groups = new Map<string, ThreadGroup>(claude.folders.map((entry) => [entry.id, entry]));
  for (const thread of threads) {
    if (thread.group) groups.set(thread.group.id, thread.group);
  }
  // What the first send will use, so the bar never says less than it will do.
  const shownGroup = group ?? draftSendGroup(undefined, environmentId, projectRef.projectId);
  // Each folder belongs to at most one project; the list offers only the shown project's.
  const ownerOf = (project: (typeof folders)[number]) =>
    groupOfProject({
      project,
      projects: folders,
      threads: threads.filter((thread) => thread.environmentId === environmentId),
      folders: claude.folders,
    });
  const ownedBy = (id: string) => folders.filter((entry) => ownerOf(entry)?.id === id);
  const offered = shownGroup ? ownedBy(shownGroup.id) : [];
  const chooseGroup = async (next: ThreadGroup) => {
    const own = ownedBy(next.id);
    const kept = own.find((entry) => entry.id === projectRef.projectId);
    const project = kept ?? own[0] ?? folders.find((entry) => entry.id === projectRef.projectId);
    if (!project) return;
    if (project.id !== projectRef.projectId) await choose(project);
    useComposerDraftStore
      .getState()
      .setLogicalProjectDraftThreadId(
        deriveLogicalProjectKeyFromSettings(
          project,
          selectProjectGroupingSettings(getClientSettings()),
        ),
        scopeProjectRef(project.environmentId, project.id),
        draftId,
        { group: next },
      );
  };

  const runsOn = gt`Runs on`;
  const places: Choice[] = [
    ...(environments.length === 0
      ? [
          {
            id: "local",
            section: runsOn,
            label: gt`Local`,
            icon: <EnvironmentMachineIcon kind="desktop" />,
            checked: !inCloud,
            run: () => setCloudPicked(false),
          },
        ]
      : environments.map((entry) => ({
          id: `environment:${entry.environmentId}`,
          section: runsOn,
          label: entry.isPrimary ? gt`Local` : entry.label,
          icon: <EnvironmentMachineIcon kind={entry.machine} />,
          checked: !inCloud && entry.environmentId === environmentId,
          disabled: !onEnvironmentChange && entry.environmentId !== environmentId,
          run: () => {
            setCloudPicked(false);
            onEnvironmentChange?.(entry.environmentId);
          },
        }))),
    ...(onStartInCloud
      ? [
          {
            id: "cloud",
            section: runsOn,
            label: gt`Cloud`,
            icon: <CloudIcon />,
            checked: inCloud,
            run: () => setCloudPicked(true),
          },
        ]
      : []),
  ];

  const cloudSection = hasPrompt ? gt`Send to` : gt`Type your task first`;
  const folderSection = gt`Folder`;
  const targets: Choice[] = inCloud
    ? cloudEnvironments.length === 0
      ? [
          {
            id: "cloud-default",
            section: cloudSection,
            label: gt`Default environment`,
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
        }))
    : [
        // A project with no folder of its own yet offers them all.
        ...(offered.length === 0 ? folders : offered)
          .toSorted(
            (x, y) =>
              Number(HOME_ROOT.test(y.workspaceRoot)) - Number(HOME_ROOT.test(x.workspaceRoot)),
          )
          .map((project) => ({
            id: `folder:${project.id}`,
            section: folderSection,
            label: folderLabel(project),
            path: project.workspaceRoot,
            icon: <FolderIcon />,
            checked: project.id === projectRef.projectId,
            run: () => void choose(project),
          })),
        {
          id: "add-folder",
          section: folderSection,
          label: gt`Choose folder…`,
          icon: <PlusIcon />,
          run: () => openCommandPalette({ open: "add-project", draftId }),
        },
      ];

  const projectSection = gt`Project`;
  const groupChoices: Choice[] = [...groups.values()].map((entry) => {
    const look = projectLook(entry.name, sidebarFolders.looks?.[entry.id]);
    return {
      id: `group:${entry.id}`,
      section: projectSection,
      label: sidebarFolders.looks?.[entry.id]?.name ?? entry.name,
      icon: <ProjectGlyph name={look.icon} style={{ color: look.color }} />,
      checked: shownGroup?.id === entry.id,
      run: () => void chooseGroup(entry),
    };
  });

  const folder = folders.find((entry) => entry.id === projectRef.projectId);
  const pickedGroup = groupChoices.find((choice) => choice.checked);

  return (
    <div className="pointer-events-auto mt-4 flex h-8 items-center justify-center gap-3 text-sm">
      <Picker
        label={inCloud ? gt`Cloud` : currentLabel}
        icon={
          inCloud ? (
            <CloudIcon className="size-3.5" />
          ) : (
            <EnvironmentMachineIcon kind={current?.machine ?? "desktop"} className="size-3.5" />
          )
        }
        choices={places}
        footer={inCloud ? null : <span ref={remoteControlSlot} className="contents" />}
      />
      <Picker
        label={inCloud ? gt`Cloud environment` : folder ? folderLabel(folder) : gt`Choose folder…`}
        icon={inCloud ? <CloudIcon className="size-3.5" /> : <FolderIcon className="size-3.5" />}
        choices={targets}
      />
      {inCloud ? null : (
        <Picker
          label={pickedGroup?.label ?? gt`Project`}
          icon={
            <span className="contents [&_svg]:size-3.5">{pickedGroup?.icon ?? <BoxIcon />}</span>
          }
          choices={groupChoices}
        />
      )}
    </div>
  );
}

/** One searchable dropdown of the bar. */
function Picker({
  label,
  icon,
  choices,
  footer,
}: {
  label: string;
  icon: ReactNode;
  choices: readonly Choice[];
  footer?: ReactNode;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const needle = foldSearchText(query.trim());
  const named = choices.filter((choice) => foldSearchText(choice.label).includes(needle));
  // Every folder shares the start of its path, so paths count only when no name matches.
  const matches =
    named.length > 0
      ? named
      : choices.filter((choice) => foldSearchText(choice.path ?? "").includes(needle));
  return (
    <Combobox
      items={choices.map((choice) => choice.id)}
      filteredItems={matches.map((choice) => choice.id)}
      autoHighlight
      itemToStringLabel={(id: string) => choices.find((choice) => choice.id === id)?.label ?? ""}
      onOpenChange={() => setQuery("")}
      value={null}
      onValueChange={(id: string | null) => choices.find((choice) => choice.id === id)?.run()}
    >
      <ComboboxTrigger render={<Button size="sm" variant="ghost-muted" />} aria-label={label}>
        {icon}
        <span className="max-w-48 truncate">{label}</span>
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
        {footer}
      </ComboboxPopup>
    </Combobox>
  );
}
