import { MAC_PERMISSION_SETTINGS_URLS } from "../permissions/MacPermission.ts";
import {
  isLocalEditorFileUrl,
  REMOTE_CAPABLE_EDITOR_IDS,
  remoteSchemeForEditor,
} from "@t3tools/contracts/editor";
import type { SystemSettingsPane } from "@t3tools/contracts/ipc";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

// oxlint-disable-next-line effecttsgo/node-builtin-import -- one short-lived question to a local CLI
import * as NodeChildProcess from "node:child_process";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- a plain directory watch for the updater
import * as NodeFS from "node:fs";

import * as Electron from "electron";

// Remote editor deep links and local editor file links must reach the OS handler.
const SAFE_WEB_PROTOCOLS = new Set(["http:", "https:"]);
const REMOTE_EDITOR_PROTOCOLS = new Set(
  REMOTE_CAPABLE_EDITOR_IDS.flatMap((id) => {
    const scheme = remoteSchemeForEditor(id);
    return scheme === undefined ? [] : [`${scheme}:`];
  }),
);

// "Use T3 Code in another app" opens these apps (apps/web/src/components/mcp/mcpApps.ts). Match
// each exact link shape the wizard sends, never a whole scheme.
const isAppLaunchUrl = (url: URL) =>
  url.protocol === "grokbot:" &&
  url.host === "app" &&
  url.pathname === "/v1/prompt" &&
  url.username.length === 0 &&
  url.password.length === 0 &&
  url.hash.length === 0 &&
  [...url.searchParams.keys()].join() === "text";

let installsOnQuit = false;

/** Lets the updater script put the waiting build in place once the app has gone. */
function installOnQuit() {
  if (installsOnQuit) return;
  installsOnQuit = true;
  Electron.app.once("quit", () => {
    NodeChildProcess.spawn("/bin/zsh", [updateScriptPath(), "--on-quit"], {
      detached: true,
      stdio: "ignore",
    }).unref();
  });
}

/** The updater script's `--check` succeeds while a newer local build is not installed. */
// Tells open windows to ask again the moment a build lands: a new installer, or a manual
// `touch release/.ready`.
let releaseWatcher: NodeFS.FSWatcher | undefined;
const watchForBuilds = () => {
  if (releaseWatcher) return;
  let settle: NodeJS.Timeout | undefined;
  try {
    releaseWatcher = NodeFS.watch(`${process.env.HOME}/Developer/Others/T3Code/release`, () => {
      clearTimeout(settle);
      // The installer is written in pieces.
      // oxlint-disable-next-line effecttsgo/global-timers -- debounces the watcher, outside any Effect
      settle = setTimeout(() => {
        for (const window of Electron.BrowserWindow.getAllWindows()) {
          void window.webContents
            .executeJavaScript('window.dispatchEvent(new Event("t3-build-ready"))')
            .catch(() => undefined);
        }
      }, 5_000);
    });
  } catch {
    // No release folder yet: the next focus asks again.
  }
};

const askForLocalBuild = () =>
  new Promise<boolean>((resolve) => {
    watchForBuilds();
    NodeChildProcess.execFile(
      "/bin/zsh",
      [updateScriptPath(), "--check"],
      { timeout: 10_000 },
      (error) => {
        if (!error) installOnQuit();
        resolve(!error);
      },
    );
  });

// Zed embeds [user@]host in the path; reject passwords and ports there.
const ZED_SSH_PATHNAME = /^\/(?:[^/@:]+@)?[^/@:]+\/.*$/;

const isRemoteEditorUrl = (url: URL) =>
  REMOTE_EDITOR_PROTOCOLS.has(url.protocol) &&
  url.username.length === 0 &&
  url.password.length === 0 &&
  (url.protocol === "zed:"
    ? url.host === "ssh" && ZED_SSH_PATHNAME.test(url.pathname)
    : url.protocol === "jetbrains:"
      ? url.host === "gateway" &&
        url.pathname === "/ssh/environment" &&
        (url.searchParams.get("h") ?? "").length > 0
      : url.host === "vscode-remote" &&
        url.pathname.startsWith("/ssh-remote+") &&
        url.pathname.length > "/ssh-remote+".length);

// The header's "Update now": opens this build's own updater script, a fixed path and nothing else.
const UPDATE_URL = "t3-update://run";
const updateScriptPath = () => `${process.env.HOME}/Documents/Scripts/update-t3.command`;

export function parseSafeExternalUrl(rawUrl: unknown): Option.Option<string> {
  if (typeof rawUrl !== "string") {
    return Option.none();
  }

  try {
    const url = new URL(rawUrl);
    return SAFE_WEB_PROTOCOLS.has(url.protocol) ||
      isAppLaunchUrl(url) ||
      isRemoteEditorUrl(url) ||
      isLocalEditorFileUrl(url)
      ? Option.some(url.href)
      : Option.none();
  } catch {
    return Option.none();
  }
}

/** Links that open in the browser, for callers such as popups that carry no identity. */
export const parseWebExternalUrl = (rawUrl: unknown): Option.Option<string> =>
  Option.filter(parseSafeExternalUrl(rawUrl), (url) =>
    SAFE_WEB_PROTOCOLS.has(new URL(url).protocol),
  );

export class ElectronShell extends Context.Service<
  ElectronShell,
  {
    readonly openExternal: (rawUrl: unknown) => Effect.Effect<boolean>;
    readonly openSystemSettings: (pane: SystemSettingsPane) => Effect.Effect<boolean>;
    readonly copyText: (text: string) => Effect.Effect<void>;
    readonly showItemInFolder: (path: string) => Effect.Effect<void>;
  }
>()("@t3tools/desktop/electron/ElectronShell") {}

/** @public */
export const make = ElectronShell.of({
  openExternal: Effect.fn("ElectronShell.openExternal")(function (rawUrl) {
    if (rawUrl === "t3-update://check") return Effect.promise(askForLocalBuild);
    if (rawUrl === UPDATE_URL) {
      return Effect.promise(() =>
        Electron.shell.openPath(updateScriptPath()).then(
          (error) => error === "",
          () => false,
        ),
      );
    }
    return Option.match(parseSafeExternalUrl(rawUrl), {
      onNone: () => Effect.succeed(false),
      onSome: (externalUrl) =>
        Effect.promise(() =>
          Electron.shell.openExternal(externalUrl).then(
            () => true,
            () => false,
          ),
        ),
    });
  }),
  openSystemSettings: Effect.fn("ElectronShell.openSystemSettings")(function (pane) {
    return Effect.promise(() =>
      Electron.shell.openExternal(MAC_PERMISSION_SETTINGS_URLS[pane]).then(
        () => true,
        () => false,
      ),
    );
  }),
  copyText: Effect.fn("ElectronShell.copyText")(function (text) {
    return Effect.promise(() => Electron.clipboard.writeText(text).catch(() => undefined));
  }),
  showItemInFolder: Effect.fn("ElectronShell.showItemInFolder")(function (path) {
    return Effect.sync(() => Electron.shell.showItemInFolder(path));
  }),
});

export const layer = Layer.succeed(ElectronShell, make);
