import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeUtil from "node:util";

// oxlint-disable-next-line t3code/no-global-process-runtime -- The native compiler targets the actual host; this script has no Effect runtime.
const hostArch = process.arch;
// oxlint-disable-next-line t3code/no-global-process-runtime -- AppKit exists only in the macOS SDK.
const hostPlatform = process.platform;

const { values } = NodeUtil.parseArgs({
  options: { output: { type: "string" }, arch: { type: "string", default: hostArch } },
});

if (hostPlatform === "darwin") {
  const targets = { arm64: ["arm64"], x64: ["x86_64"], universal: ["arm64", "x86_64"] }[
    values.arch
  ];
  if (targets === undefined) throw new Error(`Unsupported macOS architecture: ${values.arch}`);
  const root = NodeURL.fileURLToPath(new URL("../../../native/steady-cursor/", import.meta.url));
  const output =
    values.output ?? NodePath.resolve(root, "build", values.arch, "steady-cursor.node");
  NodeFS.mkdirSync(NodePath.dirname(output), { recursive: true });
  NodeChildProcess.execFileSync(
    "xcrun",
    [
      "clang",
      ...targets.flatMap((target) => ["-arch", target]),
      "-fobjc-arc",
      "-O2",
      "-Wall",
      "-Werror",
      "-mmacosx-version-min=13.0",
      "-bundle",
      NodePath.resolve(root, "steady_cursor.m"),
      "-framework",
      "AppKit",
      "-framework",
      "QuartzCore",
      "-o",
      output,
    ],
    { stdio: "inherit" },
  );
}
