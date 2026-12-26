/** Project names that hold many apps or none, so they never name a folder of their own. */
const SHARED_PROJECTS = new Set(["no project", "mac apps", "personal"]);

/** The app a chat is about: its own project, else the longest project name its title mentions. */
export function appOfChat<P extends { readonly id: string; readonly title: string }>(
  thread: { readonly projectId: string; readonly title: string },
  projects: ReadonlyArray<P>,
): P | undefined {
  const apps = projects.filter((project) => !SHARED_PROJECTS.has(project.title.toLowerCase()));
  const own = apps.find((project) => project.id === thread.projectId);
  if (own) return own;
  const words = (text: string) =>
    ` ${text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .join(" ")} `;
  const title = words(thread.title);
  return apps
    .filter((project) => title.includes(words(project.title)))
    .toSorted((a, b) => b.title.length - a.title.length)[0];
}
