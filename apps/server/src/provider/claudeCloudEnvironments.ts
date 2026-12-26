import type { ClaudeCloudEnvironmentsResult } from "@t3tools/contracts/agentSessions";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as NodeOS from "node:os";

import * as ProcessRunner from "../processRunner.ts";

const Credentials = Schema.fromJsonString(
  Schema.Struct({ claudeAiOauth: Schema.Struct({ accessToken: Schema.String }) }),
);
const Account = Schema.fromJsonString(
  Schema.Struct({ oauthAccount: Schema.Struct({ organizationUuid: Schema.String }) }),
);
const decodeCredentials = Schema.decodeEffect(Credentials);
const decodeAccount = Schema.decodeEffect(Account);
const Response = Schema.Struct({
  environments: Schema.Array(
    Schema.Struct({ environment_id: Schema.String, name: Schema.String, kind: Schema.String }),
  ),
});

/**
 * The signed-in account's Claude cloud environments, read with Claude Code's own
 * sign-in from the macOS keychain. The token goes only to api.anthropic.com.
 * Empty on any failure: the menu then offers the account's default environment.
 */
export const readClaudeCloudEnvironments = Effect.fn("readClaudeCloudEnvironments")(
  function* () {
    const runner = yield* ProcessRunner.ProcessRunner;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const client = yield* HttpClient.HttpClient;

    const keychain = yield* runner.run({
      command: "/usr/bin/security",
      args: [
        "find-generic-password",
        "-s",
        "Claude Code-credentials",
        "-a",
        NodeOS.userInfo().username,
        "-w",
      ],
      timeout: "30 seconds",
    });
    const { claudeAiOauth } = yield* decodeCredentials(keychain.stdout.trim());
    const { oauthAccount } = yield* fs
      .readFileString(path.join(NodeOS.homedir(), ".claude.json"))
      .pipe(Effect.flatMap(decodeAccount));

    const response = yield* client.execute(
      HttpClientRequest.get("https://api.anthropic.com/v1/environment_providers").pipe(
        HttpClientRequest.setHeaders({
          authorization: `Bearer ${claudeAiOauth.accessToken}`,
          "anthropic-version": "2023-06-01",
          "anthropic-beta": "ccr-byoc-2025-07-29",
          "x-organization-uuid": oauthAccount.organizationUuid,
        }),
      ),
    );
    const body = yield* HttpClientResponse.schemaBodyJson(Response)(
      yield* HttpClientResponse.filterStatusOk(response),
    );
    return {
      environments: body.environments
        // Bridge entries are this and other computers under Remote Control, not cloud.
        .filter((entry) => entry.kind !== "bridge")
        .map((entry) => ({ id: entry.environment_id, name: entry.name })),
    } satisfies ClaudeCloudEnvironmentsResult;
  },
  Effect.timeout("40 seconds"),
  Effect.tapError((error) =>
    Effect.logWarning("Could not list Claude cloud environments", { reason: error._tag }),
  ),
  Effect.orElseSucceed((): ClaudeCloudEnvironmentsResult => ({ environments: [] })),
);
