// What Claude Code carries into a chat: connectors, MCP servers, plugins and skills,
// what each costs, and its switch. The switches are Claude's own, in its settings.json.
// oxlint-disable effecttsgo/node-builtin-import -- plain files in and out, behind one Effect.tryPromise in ws.ts
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { ClaudeTool, ClaudeToolSwitch } from "@t3tools/contracts/claudeTools";

type Json = Record<string, unknown>;

const record = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
const list = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);
const strings = (value: unknown) => list(value).filter((item) => typeof item === "string");

const readJson = async (file: string): Promise<unknown> => {
  try {
    return JSON.parse(await NodeFSP.readFile(file, "utf8"));
  } catch {
    return undefined;
  }
};
const entries = async (directory: string) => {
  try {
    return (await NodeFSP.readdir(directory)).map((name) => NodePath.join(directory, name));
  } catch {
    return [];
  }
};

/** About four letters to a token. */
const about = (letters: number) => Math.ceil(letters / 4);
const base = (plugin: string) => plugin.split("@")[0]!;
const slug = (name: string) => name.replace(/[^A-Za-z0-9-]/g, "_");
const isId = (name: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(name);

interface Cost {
  readonly tokens: number;
  readonly used: number;
}

/** A skill, command or agent file: its name and description ride in every chat, the rest comes when used. */
const card = async (file: string): Promise<Cost | undefined> => {
  let text: string;
  try {
    text = await NodeFSP.readFile(file, "utf8");
  } catch {
    return undefined;
  }
  const lines = text.split("\n");
  let head = 0;
  let taking = false;
  if (lines[0] === "---") {
    for (const line of lines.slice(1)) {
      if (line === "---") break;
      if (!line.startsWith(" ")) {
        taking = line.startsWith("name:") || line.startsWith("description:");
      }
      if (taking) head += line.length + 1;
    }
  }
  return { tokens: about(head), used: about(text.length) };
};

const weigh = async (plugin: string): Promise<Cost | undefined> => {
  const skills = (await entries(NodePath.join(plugin, "skills"))).map((directory) =>
    NodePath.join(directory, "SKILL.md"),
  );
  const files = [
    ...skills,
    ...(await entries(NodePath.join(plugin, "commands"))),
    ...(await entries(NodePath.join(plugin, "agents"))),
  ].filter((file) => file.endsWith(".md"));
  const cards = (await Promise.all(files.map(card))).filter((cost) => cost !== undefined);
  if (cards.length === 0) return undefined;
  return cards.reduce((sum, cost) => ({
    tokens: sum.tokens + cost.tokens,
    used: sum.used + cost.used,
  }));
};

/** Plugins that are on this machine, by name: the command line's and the desktop app's. */
const pluginFolders = async (home: string) => {
  const folders = new Map<string, string>();
  const installed = record(
    record(await readJson(NodePath.join(home, ".claude/plugins/installed_plugins.json"))).plugins,
  );
  for (const [key, versions] of Object.entries(installed)) {
    const path = record(list(versions).at(-1)).installPath;
    if (typeof path === "string") folders.set(base(key).toLowerCase(), path);
  }
  const app = NodePath.join(home, "Library/Application Support/Claude/local-agent-mode-sessions");
  for (const account of await entries(app)) {
    for (const organization of await entries(account)) {
      for (const directory of await entries(NodePath.join(organization, "rpm"))) {
        const manifest = record(
          await readJson(NodePath.join(directory, ".claude-plugin/plugin.json")),
        );
        if (typeof manifest.name === "string") {
          folders.set(manifest.name.toLowerCase(), directory);
        }
      }
    }
  }
  return folders;
};

/** What one transcript says went into its chat, in letters. */
interface Weights {
  readonly servers: Map<string, number>;
  readonly skills: Map<string, number>;
}

const MARKS = ["deferred_tools_delta", "mcp_instructions_delta", "skill_listing"].map(
  (type) => `"type":"${type}"`,
);

const readWeights = async (file: string): Promise<Weights> => {
  const data = await NodeFSP.readFile(file);
  const names = new Map<string, number>();
  const words = new Map<string, number>();
  const skills = new Map<string, number>();
  for (const mark of MARKS) {
    let from = 0;
    for (;;) {
      const hit = data.indexOf(mark, from);
      if (hit < 0) break;
      const start = data.lastIndexOf(10, hit) + 1;
      const newline = data.indexOf(10, hit);
      const end = newline < 0 ? data.length : newline;
      from = end;
      let attachment: Json;
      try {
        attachment = record(record(JSON.parse(data.toString("utf8", start, end))).attachment);
      } catch {
        continue;
      }
      const added = strings(attachment.addedNames);
      if (attachment.type === "deferred_tools_delta") {
        const byServer = new Map<string, number>();
        for (const name of added) {
          const server = /^mcp__(.+?)__/.exec(name)?.[1];
          if (server) byServer.set(server, (byServer.get(server) ?? 0) + name.length + 1);
        }
        for (const [server, letters] of byServer) {
          names.set(server, Math.max(names.get(server) ?? 0, letters));
        }
      } else if (attachment.type === "mcp_instructions_delta") {
        const blocks = strings(attachment.addedBlocks);
        for (const [index, name] of added.entries()) {
          words.set(slug(name), blocks[index]?.length ?? 0);
        }
      } else if (attachment.type === "skill_listing" && typeof attachment.content === "string") {
        for (const line of attachment.content.split("\n")) {
          const colon = line.indexOf(": ");
          if (line.startsWith("- ") && colon > 2) {
            skills.set(line.slice(2, colon), line.length + 1);
          }
        }
      }
    }
  }
  const servers = new Map<string, number>();
  for (const server of new Set([...names.keys(), ...words.keys()])) {
    servers.set(server, (names.get(server) ?? 0) + (words.get(server) ?? 0));
  }
  return { servers, skills };
};

/** A transcript is read again only after it changes. */
const weightsRead = new Map<string, { readonly at: number; readonly weights: Weights }>();

/** What really went into recent chats. The newest chat that mentions a thing wins. */
const measured = async (home: string) => {
  const files = (
    await Promise.all(
      (await entries(NodePath.join(home, ".claude/projects"))).map(async (project) =>
        (await entries(project)).filter((file) => file.endsWith(".jsonl")),
      ),
    )
  ).flat();
  const dated = await Promise.all(
    files.map(async (file) => ({
      file,
      at: await NodeFSP.stat(file).then(
        (stats) => stats.mtimeMs,
        () => 0,
      ),
    })),
  );
  const servers = new Map<string, number>();
  const skills = new Map<string, number>();
  const plugins = new Map<string, number>();
  // One at a time: transcripts are large.
  for (const { file, at } of dated.toSorted((a, b) => b.at - a.at).slice(0, 400)) {
    let cached = weightsRead.get(file);
    if (cached?.at !== at) {
      try {
        cached = { at, weights: await readWeights(file) };
      } catch {
        continue;
      }
      weightsRead.set(file, cached);
    }
    for (const [key, letters] of cached.weights.servers) {
      if (!servers.has(key)) servers.set(key, about(letters));
    }
    const byPlugin = new Map<string, number>();
    for (const [key, letters] of cached.weights.skills) {
      if (!skills.has(key)) skills.set(key, about(letters));
      const colon = key.indexOf(":");
      if (colon > 0) {
        const plugin = key.slice(0, colon).toLowerCase();
        byPlugin.set(plugin, (byPlugin.get(plugin) ?? 0) + letters);
      }
    }
    for (const [key, letters] of byPlugin) {
      if (!plugins.has(key)) plugins.set(key, about(letters));
    }
  }
  return { servers, skills, plugins };
};

const catalogCosts = async (home: string) => {
  const catalog = record(
    record(
      record(await readJson(NodePath.join(home, ".claude/plugins/plugin-catalog-cache.json")))
        .catalog,
    ).plugins,
  );
  const costs = new Map<string, { tokens: number | null; used: number | null }>();
  for (const [key, plugin] of Object.entries(catalog)) {
    const versions = Object.entries(record(record(plugin).tokens));
    const newest = record(versions.toSorted(([a], [b]) => b.localeCompare(a))[0]?.[1]);
    const name = base(key).toLowerCase();
    // Anthropic's own listing wins over another of the same name.
    if (!costs.has(name) || key.endsWith("@claude-plugins-official")) {
      costs.set(name, {
        tokens: typeof newest.always_on === "number" ? newest.always_on : null,
        used: typeof newest.on_invoke === "number" ? newest.on_invoke : null,
      });
    }
  }
  return costs;
};

const skillFiles = async (home: string) => {
  const files = new Map<string, string>();
  const root = NodePath.join(home, ".claude/skills");
  for (const directory of await entries(root)) {
    if (NodePath.basename(directory) === "synced") continue;
    files.set(NodePath.basename(directory), NodePath.join(directory, "SKILL.md"));
  }
  for (const account of await entries(NodePath.join(root, "synced"))) {
    for (const directory of await entries(account)) {
      files.set(
        `anthropic-skills:${NodePath.basename(directory)}`,
        NodePath.join(directory, "SKILL.md"),
      );
    }
  }
  return files;
};

export const readClaudeTools = async (home = NodeOS.homedir()): Promise<ClaudeTool[]> => {
  const settings = record(await readJson(NodePath.join(home, ".claude/settings.json")));
  const state = record(await readJson(NodePath.join(home, ".claude.json")));
  const seen = await measured(home);
  const tools: ClaudeTool[] = [];

  const denied = new Set(
    list(settings.deniedMcpServers).flatMap((entry) => strings([record(entry).serverName])),
  );
  const servers = new Set([
    ...denied,
    ...strings(await readJson(NodePath.join(home, ".claude/bin/toggle-servers.json"))),
    ...Object.keys(record(state.mcpServers)),
    ...strings(state.claudeAiMcpEverConnected),
  ]);
  for (const key of servers) {
    if (isId(key)) continue;
    const connector = key.startsWith("claude.ai ");
    tools.push({
      group: connector ? "connector" : "server",
      key,
      name: connector ? key.slice("claude.ai ".length) : key,
      tokens: seen.servers.get(slug(key)) ?? null,
      used: null,
      on: !denied.has(key),
    });
  }

  const enabled = record(settings.enabledPlugins);
  const plugins = new Map<string, boolean>();
  for (const [key, value] of Object.entries(enabled)) {
    if (key.endsWith("@builtin")) continue;
    const name = base(key).toLowerCase();
    plugins.set(name, plugins.get(name) === true || value === true);
  }
  const catalog = await catalogCosts(home);
  const folders = await pluginFolders(home);
  for (const [name, on] of plugins) {
    const folder = folders.get(name);
    const cost = folder === undefined ? catalog.get(name) : await weigh(folder);
    tools.push({
      group: "plugin",
      key: name,
      name,
      tokens: seen.plugins.get(name) ?? cost?.tokens ?? null,
      used: cost?.used ?? null,
      on,
    });
  }

  const overrides = record(settings.skillOverrides);
  const files = await skillFiles(home);
  for (const key of new Set([...files.keys(), ...Object.keys(overrides)])) {
    const file = files.get(key);
    const cost = file === undefined ? undefined : await card(file);
    // A folder without a SKILL.md is not a skill.
    if (cost === undefined && !(key in overrides)) continue;
    tools.push({
      group: "skill",
      key,
      name: key.replace("anthropic-skills:", ""),
      tokens: seen.skills.get(key) ?? cost?.tokens ?? null,
      used: cost?.used ?? null,
      on: overrides[key] === undefined || overrides[key] === "on",
    });
  }
  return tools;
};

const writeJson = async (file: string, value: unknown) => {
  const temporary = `${file}.t3-tmp`;
  await NodeFSP.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await NodeFSP.rename(temporary, file);
};

/** Flips one switch and leaves the rest of the settings as they were. New chats pick it up. */
export const setClaudeTool = async (
  { group, key, on }: ClaudeToolSwitch,
  home = NodeOS.homedir(),
) => {
  // A link keeps pointing at the file that is written.
  const file = await NodeFSP.realpath(NodePath.join(home, ".claude/settings.json"));
  // A file that cannot be read is never written over: both of these throw.
  const parsed: unknown = JSON.parse(await NodeFSP.readFile(file, "utf8"));
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("settings.json is not an object");
  }
  const settings = parsed as Json;
  if (group === "plugin") {
    const enabled = { ...record(settings.enabledPlugins) };
    for (const name of Object.keys(enabled)) {
      if (base(name).toLowerCase() === key && !name.endsWith("@builtin")) enabled[name] = on;
    }
    settings.enabledPlugins = enabled;
  } else if (group === "skill") {
    settings.skillOverrides = {
      ...record(settings.skillOverrides),
      [key]: on ? "on" : "user-invocable-only",
    };
  } else {
    const denied = list(settings.deniedMcpServers).filter(
      (entry) => record(entry).serverName !== key,
    );
    settings.deniedMcpServers = on ? denied : [...denied, { serverName: key }];
    // A switched-on connector leaves the deny list, so its name is kept for `toggle`.
    const known = NodePath.join(home, ".claude/bin/toggle-servers.json");
    const names = strings(await readJson(known));
    if (!names.includes(key)) {
      await NodeFSP.mkdir(NodePath.dirname(known), { recursive: true });
      await writeJson(known, [...names, key].toSorted());
    }
  }
  await writeJson(file, settings);
};
