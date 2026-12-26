import type { ClaudeDesktopSidebarResult } from "@t3tools/contracts/agentSessions";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as NodeOS from "node:os";

const Config = Schema.fromJsonString(
  Schema.Struct({
    preferences: Schema.Struct({
      epitaxyPrefs: Schema.Struct({
        "dframe-group-scopes": Schema.Record(
          Schema.String,
          Schema.Struct({
            groups: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
            assignments: Schema.Record(Schema.String, Schema.String),
          }),
        ),
      }),
    }),
  }),
);

const Session = Schema.fromJsonString(
  Schema.Struct({
    sessionId: Schema.String,
    cliSessionId: Schema.String,
    cwd: Schema.String,
    title: Schema.optional(Schema.String),
    isArchived: Schema.optional(Schema.Boolean),
  }),
);

/**
 * Claude Desktop's sidebar as it is on disk now: its Claude Code chats and the
 * group each is filed under. Empty when the app is missing or its files changed
 * shape.
 */
export const readClaudeDesktopSidebar = Effect.fn("readClaudeDesktopSidebar")(function* (
  root?: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const base = root ?? path.join(NodeOS.homedir(), "Library", "Application Support", "Claude");

  const read = <A>(filePath: string, schema: Schema.Decoder<A>) =>
    fs
      .readFileString(filePath)
      .pipe(Effect.flatMap(Schema.decodeUnknownEffect(schema)), Effect.option);
  const list = (directory: string) =>
    fs.readDirectory(directory).pipe(
      Effect.orElseSucceed(() => []),
      Effect.map((names) => names.map((name) => path.join(directory, name))),
    );

  const config = yield* read(path.join(base, "claude_desktop_config.json"), Config);
  const groupBySession = new Map<string, string>();
  if (Option.isSome(config)) {
    const scopes = config.value.preferences.epitaxyPrefs["dframe-group-scopes"];
    for (const scope of Object.values(scopes)) {
      const names = new Map(scope.groups.map((group) => [group.id, group.name]));
      for (const [key, groupId] of Object.entries(scope.assignments)) {
        const name = names.get(groupId);
        if (name !== undefined) groupBySession.set(key.replace(/^code:/, ""), name);
      }
    }
  }

  const accounts = yield* list(path.join(base, "claude-code-sessions"));
  const organizations = (yield* Effect.forEach(accounts, list)).flat();
  const files = (yield* Effect.forEach(organizations, list))
    .flat()
    .filter((file) => file.endsWith(".json"));
  const sessions = yield* Effect.forEach(files, (file) => read(file, Session), {
    concurrency: 16,
  });

  return {
    sessions: sessions.flatMap(
      Option.match({
        onNone: () => [],
        onSome: (session) => [
          {
            cliSessionId: session.cliSessionId,
            cwd: session.cwd,
            title: session.title ?? "",
            isArchived: session.isArchived ?? false,
            group: groupBySession.get(session.sessionId) ?? null,
          },
        ],
      }),
    ),
  } satisfies ClaudeDesktopSidebarResult;
});
