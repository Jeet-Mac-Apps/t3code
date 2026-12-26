import type { ServerProcessDiagnosticsResult } from "@t3tools/contracts/server";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** Names the chat behind each agent process, matched by the session it was started or resumed with. */
export const annotateProcessThreads = (
  sql: SqlClient.SqlClient,
  result: ServerProcessDiagnosticsResult,
) =>
  sql<{ readonly sessionId: string | null; readonly title: string }>`
    SELECT json_extract(p.payload_json, '$.nativeThreadRef.nativeId') AS "sessionId",
           t.title AS "title"
    FROM orchestration_v2_projection_provider_threads p
    JOIN orchestration_v2_projection_threads t ON t.thread_id = p.thread_id
  `.pipe(
    Effect.map((rows) => {
      const titles = new Map(rows.map((row) => [row.sessionId, row.title]));
      return {
        ...result,
        processes: result.processes.map((process) => {
          const session = /--(?:resume|session-id)[= ]([\w-]+)/.exec(process.command)?.[1];
          const title = session ? titles.get(session)?.trim() : undefined;
          return title ? { ...process, threadTitle: title } : process;
        }),
      };
    }),
    // The list of processes is worth showing even when the names cannot be read.
    Effect.orElseSucceed(() => result),
  );
