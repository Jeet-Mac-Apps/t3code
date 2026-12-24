/**
 * The one project a message names, by its title or a folder it tracks, as a whole word. Null when
 * none or more than one matches, so a chat is never filed on a guess.
 */
export function matchProjectFromPrompt<
  Project extends {
    readonly title: string;
    readonly trackedFolders?: ReadonlyArray<{ readonly name: string }> | undefined;
  },
>(prompt: string, projects: ReadonlyArray<Project>): Project | null {
  const words = ` ${prompt.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const matches = projects.filter((project) =>
    [project.title, ...(project.trackedFolders ?? []).map((folder) => folder.name)].some((name) => {
      const needle = name
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
      return needle.length > 2 && words.includes(` ${needle} `);
    }),
  );
  return matches.length === 1 ? matches[0]! : null;
}
