import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";

class SteadyCursorLoadError extends Schema.TaggedError<SteadyCursorLoadError>()(
  "SteadyCursorLoadError",
  { cause: Schema.Defect() },
) {}

/** Loads the macOS module that skips redundant cursor changes; see native/steady-cursor. */
export const load = Effect.gen(function* () {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  if (environment.platform !== "darwin") return;
  const file = environment.isPackaged
    ? environment.path.join(environment.resourcesPath, "steady-cursor", "steady-cursor.node")
    : environment.path.join(
        environment.rootDir,
        "native",
        "steady-cursor",
        "build",
        environment.processArch,
        "steady-cursor.node",
      );
  yield* Effect.try({
    try: () => process.dlopen({ exports: {} }, file),
    catch: (cause) => new SteadyCursorLoadError({ cause }),
  }).pipe(
    Effect.catch((cause) => Effect.logWarning("desktop.steadyCursor.unavailable", { cause })),
  );
}).pipe(Effect.withSpan("desktop.steadyCursor.load"));
