import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { readClaudeDesktopSidebar } from "./ClaudeDesktopSidebar.ts";

it.layer(Layer.merge(NodeServices.layer, SqlitePersistence.layerMemory))(
  "readClaudeDesktopSidebar",
  (it) => {
    it.effect("follows sessions that change, break and disappear between reads", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const root = yield* fs.makeTempDirectoryScoped();
        const folder = path.join(root, "claude-code-sessions", "account", "organization");
        yield* fs.makeDirectory(folder, { recursive: true });
        const file = path.join(folder, "local_1.json");
        const write = (title: string, at: number) =>
          fs
            .writeFileString(
              file,
              JSON.stringify({ sessionId: "local_1", cliSessionId: "cli-1", cwd: "/tmp", title }),
            )
            .pipe(Effect.andThen(fs.utimes(file, at, at)));
        const titles = readClaudeDesktopSidebar(root).pipe(
          Effect.map((result) => result.sessions.map((session) => session.title)),
        );

        yield* write("one", 1000);
        expect(yield* titles).toEqual(["one"]);
        // Same size and time: proves an unchanged file is not read again.
        yield* write("two", 1000);
        expect(yield* titles).toEqual(["one"]);
        yield* write("two", 1001);
        expect(yield* titles).toEqual(["two"]);
        // Same time, other size.
        yield* write("three", 1001);
        expect(yield* titles).toEqual(["three"]);

        yield* fs.writeFileString(file, '{"sessionId":');
        expect(yield* titles).toEqual([]);
        yield* write("four", 1002);
        expect(yield* titles).toEqual(["four"]);

        yield* fs.remove(file);
        expect(yield* titles).toEqual([]);
      }),
    );
  },
);
