import { RegistryContext } from "@effect/atom-react";
import { scopeProject } from "@t3tools/client-runtime/state/models";
import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { DraftId } from "~/composerDraftStore";
import { environmentProjects } from "~/state/projects";
import { render } from "../../../test/render";
import { NewChatRunBar } from "./NewChatRunBar";

const ENVIRONMENT_ID = EnvironmentId.make("environment-local");
const folder = (title: string, workspaceRoot: string) =>
  scopeProject(ENVIRONMENT_ID, {
    id: ProjectId.make(title),
    title,
    workspaceRoot,
    repositoryIdentity: null,
    defaultModelSelection: null,
    projectIcon: { kind: "monogram", text: "R", color: "blue" },
    scripts: [],
    createdAt: "2026-03-17T19:12:28.000Z",
    updatedAt: "2026-03-17T19:12:28.000Z",
  });
const HOME = folder("Home", "/Users/me");
const FUEL = folder("Fuel", "/Users/me/Mac Apps/Fuel");
const ALFRED = folder("Alfred", "/Users/me/Mac Apps/Alfred");

const LAPTOP_ID = EnvironmentId.make("environment-laptop");

it("takes typing as soon as it opens, and Enter picks the match", async () => {
  using registry = Object.assign(
    AtomRegistry.make({
      initialValues: [Atom.initialValue(environmentProjects.projectsAtom, [ALFRED, FUEL, HOME])],
    }),
    {
      [Symbol.dispose]() {
        registry.dispose();
      },
    },
  );
  registry.mount(environmentProjects.projectsAtom);
  const onEnvironmentChange = vi.fn();
  await using _app = await render(
    <RegistryContext value={registry}>
      <NewChatRunBar
        draftId={DraftId.make("draft")}
        projectRef={{ environmentId: ENVIRONMENT_ID, projectId: HOME.id }}
        environmentId={ENVIRONMENT_ID}
        environments={[
          {
            environmentId: ENVIRONMENT_ID,
            projectId: null,
            label: "Mac",
            isPrimary: true,
            machine: "desktop",
          },
          {
            environmentId: LAPTOP_ID,
            projectId: null,
            label: "Laptop",
            isPrimary: false,
            machine: "laptop",
          },
        ]}
        onEnvironmentChange={onEnvironmentChange}
        onStartInCloud={undefined}
        remoteControlSlot={() => undefined}
      />
    </RegistryContext>,
  );

  await userEvent.click(page.getByRole("combobox", { name: "Local" }));
  await expect.element(page.getByRole("combobox", { name: "Search" })).toHaveFocus();
  await expect.element(page.getByRole("option", { name: "Whole Mac" })).toBeVisible();
  await userEvent.keyboard("fue");
  await expect.element(page.getByRole("option", { name: "Fuel" })).toBeVisible();
  expect(page.getByRole("option").elements()).toHaveLength(1);
  await userEvent.keyboard("{Backspace}{Backspace}{Backspace}lap{Enter}");
  expect(onEnvironmentChange).toHaveBeenCalledExactlyOnceWith(LAPTOP_ID);
  await expect.element(page.getByRole("option")).not.toBeInTheDocument();
});
