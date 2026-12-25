import { useNavigate } from "@tanstack/react-router";
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ScopedProjectRef } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import {
  BookmarkPlusIcon,
  CheckIcon,
  ChevronDownIcon,
  CloudIcon,
  LayersIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";

import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { moveDraftToProject } from "~/lib/moveDraftToProject";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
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
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../ui/menu";

/** A folder and branch the user saved, to start a new chat there again. */
const Preset = Schema.Struct({
  projectKey: Schema.String,
  branch: Schema.NullOr(Schema.String),
  envMode: Schema.Literals(["local", "worktree"]),
});
const Presets = Schema.Array(Preset);
const NO_PRESETS: typeof Presets.Type = [];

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
  onStartInCloud: ((prompt: string) => void) | undefined;
  /** The composer draws the Remote Control switch here; it owns the model options. */
  remoteControlSlot: (element: HTMLSpanElement | null) => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const projects = useProjects();
  const openProjectDraft = useNewThreadHandler();
  const [presets, setPresets] = useLocalStorage("t3code:new-chat-presets", NO_PRESETS, Presets);
  const branch = useComposerDraftStore((s) => s.getDraftSession(draftId)?.branch ?? null);
  const envMode = useComposerDraftStore((s) => s.getDraftSession(draftId)?.envMode ?? "local");
  // A boolean, so typing does not re-render the bar.
  const hasPrompt = useComposerDraftStore(
    (s) => (s.getComposerDraft(draftId)?.prompt.trim() ?? "") !== "",
  );
  const current = environments.find((entry) => entry.environmentId === environmentId);
  const currentLabel = !current || current.isPrimary ? gt`Local` : current.label;
  const projectKey = scopedProjectKey(projectRef);

  const projectFor = (key: string) =>
    projects.find(
      (project) => scopedProjectKey(scopeProjectRef(project.environmentId, project.id)) === key,
    );
  const presetLabel = (preset: (typeof Presets.Type)[number]) => {
    const title = projectFor(preset.projectKey)?.title ?? gt`Missing folder`;
    return preset.branch ? `${title} · ${preset.branch}` : title;
  };
  const apply = async (preset: (typeof Presets.Type)[number]) => {
    const project = projectFor(preset.projectKey);
    if (!project) return;
    const ref = scopeProjectRef(project.environmentId, project.id);
    const workspace = { branch: preset.branch, envMode: preset.envMode };
    if (preset.projectKey === projectKey || moveDraftToProject(draftId, project)) {
      useComposerDraftStore.getState().setDraftThreadContext(draftId, {
        ...workspace,
        worktreePath: null,
        projectRef: ref,
        workspaceExplicit: true,
      });
    } else {
      // An empty draft stays with its project, so open the preset's own.
      await openProjectDraft(ref, workspace);
    }
  };
  const save = () =>
    setPresets((all) => [
      ...all.filter((entry) => entry.projectKey !== projectKey || entry.branch !== branch),
      { projectKey, branch, envMode },
    ]);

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
            {onStartInCloud ? (
              <MenuItem
                disabled={!hasPrompt}
                onClick={() =>
                  onStartInCloud(
                    useComposerDraftStore.getState().getComposerDraft(draftId)?.prompt.trim() ?? "",
                  )
                }
              >
                <CloudIcon />
                {hasPrompt ? gt`Send to Cloud` : gt`Cloud: type a task first`}
              </MenuItem>
            ) : null}
          </MenuGroup>
          <MenuSeparator />
          <MenuSub>
            <MenuSubTrigger>
              <LayersIcon />
              {gt`Environments`}
            </MenuSubTrigger>
            <MenuSubPopup className="min-w-60">
              {presets.map((preset) => (
                <MenuItem
                  key={`${preset.projectKey}:${preset.branch}`}
                  disabled={!projectFor(preset.projectKey)}
                  onClick={() => void apply(preset)}
                >
                  {presetLabel(preset)}
                  {preset.projectKey === projectKey && preset.branch === branch ? (
                    <CheckIcon className="ms-auto" />
                  ) : null}
                </MenuItem>
              ))}
              {presets.length > 0 ? <MenuSeparator /> : null}
              <MenuItem onClick={save}>
                <BookmarkPlusIcon />
                {gt`Save this folder and branch`}
              </MenuItem>
              {presets.length > 0 ? (
                <MenuSub>
                  <MenuSubTrigger>
                    <Trash2Icon />
                    {gt`Remove`}
                  </MenuSubTrigger>
                  <MenuSubPopup>
                    {presets.map((preset) => (
                      <MenuItem
                        key={`${preset.projectKey}:${preset.branch}`}
                        onClick={() =>
                          setPresets((all) =>
                            all.filter(
                              (entry) =>
                                entry.projectKey !== preset.projectKey ||
                                entry.branch !== preset.branch,
                            ),
                          )
                        }
                      >
                        {presetLabel(preset)}
                      </MenuItem>
                    ))}
                  </MenuSubPopup>
                </MenuSub>
              ) : null}
            </MenuSubPopup>
          </MenuSub>
          <MenuItem onClick={() => void navigate({ to: "/settings/connections" })}>
            <PlusIcon />
            {gt`Add SSH connection…`}
          </MenuItem>
        </MenuPopup>
      </Menu>
      <span ref={remoteControlSlot} className="contents" />
    </div>
  );
}
