import type { ClaudeDesktopSidebarResult } from "@t3tools/contracts/agentSessions";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as NodeOS from "node:os";

const Config = Schema.fromJsonString(
  Schema.Struct({
    preferences: Schema.Struct({
      epitaxyPrefs: Schema.Struct({
        "dframe-code-sections": Schema.optional(
          Schema.Record(
            Schema.String,
            Schema.Struct({
              sections: Schema.Array(
                Schema.Struct({
                  id: Schema.String,
                  kind: Schema.String,
                  name: Schema.String,
                  order: Schema.Number,
                }),
              ),
            }),
          ),
        ),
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
    lastActivityAt: Schema.optional(Schema.Number),
  }),
);

// Every client asks twice a minute, and the files run to tens of megabytes that rarely change.
const parsedSessions = new Map<
  string,
  { readonly stamp: string; readonly session: Option.Option<typeof Session.Type> }
>();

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
  const folders: Array<{ id: string; name: string }> = [];
  if (Option.isSome(config)) {
    const sections = config.value.preferences.epitaxyPrefs["dframe-code-sections"];
    for (const scope of Object.values(sections ?? {})) {
      folders.push(
        ...scope.sections
          .filter((section) => section.kind === "manual")
          .toSorted((a, b) => a.order - b.order)
          .map(({ id, name }) => ({ id, name })),
      );
    }
    const folderNames = new Map(folders.map((folder) => [folder.id, folder.name]));
    const scopes = config.value.preferences.epitaxyPrefs["dframe-group-scopes"];
    for (const scope of Object.values(scopes)) {
      const names = new Map(scope.groups.map((group) => [group.id, group.name]));
      for (const [key, groupId] of Object.entries(scope.assignments)) {
        const name = folderNames.get(groupId) ?? names.get(groupId);
        if (name !== undefined) groupBySession.set(key.replace(/^code:/, ""), name);
      }
    }
  }

  const accounts = yield* list(path.join(base, "claude-code-sessions"));
  const organizations = (yield* Effect.forEach(accounts, list)).flat();
  const files = (yield* Effect.forEach(organizations, list))
    .flat()
    .filter((file) => file.endsWith(".json"));
  const readSession = Effect.fnUntraced(function* (file: string) {
    const info = yield* fs.stat(file).pipe(Effect.option);
    if (Option.isNone(info)) return Option.none<typeof Session.Type>();
    const modified = Option.match(info.value.mtime, { onNone: () => 0, onSome: Number });
    const stamp = `${modified}-${info.value.size}`;
    const known = parsedSessions.get(file);
    if (known?.stamp === stamp) return known.session;
    const session = yield* read(file, Session);
    // A file caught half written is read again next time.
    if (Option.isSome(session)) parsedSessions.set(file, { stamp, session });
    return session;
  });
  const sessions = yield* Effect.forEach(files, readSession, { concurrency: 16 });
  const present = new Set(files);
  for (const file of parsedSessions.keys()) {
    if (!present.has(file)) parsedSessions.delete(file);
  }

  // A chat started in T3 has its own thread id; only its provider thread names the Claude session.
  const sql = yield* SqlClient.SqlClient;
  const owners = yield* sql<{ readonly threadId: string; readonly nativeId: string | null }>`
    SELECT threads.thread_id AS "threadId",
      json_extract(provider.payload_json, '$.nativeThreadRef.nativeId') AS "nativeId"
    FROM orchestration_v2_projection_threads AS threads
    LEFT JOIN orchestration_v2_projection_provider_threads AS provider
      ON provider.thread_id = threads.thread_id AND provider.owner_node_id IS NULL
    WHERE threads.deleted_at IS NULL
  `.pipe(Effect.orDie);
  const threadsBySession = new Map<string, Set<string>>();
  for (const { threadId, nativeId } of owners) {
    for (const key of [nativeId, threadId.slice(threadId.lastIndexOf(":") + 1)]) {
      if (key === null) continue;
      threadsBySession.set(key, (threadsBySession.get(key) ?? new Set()).add(threadId));
    }
  }
  // Threads made in T3 come before imported copies, and the importer's copy before older ones.
  const rank = (id: string) =>
    id.startsWith("claude-import:") ? 2 : id.startsWith("import:") ? 1 : 0;

  return {
    folders,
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
            lastActivityAt: session.lastActivityAt ?? 0,
            threadIds: [...(threadsBySession.get(session.cliSessionId) ?? [])].sort(
              (a, b) => rank(a) - rank(b),
            ),
          },
        ],
      }),
    ),
  } satisfies ClaudeDesktopSidebarResult;
});
