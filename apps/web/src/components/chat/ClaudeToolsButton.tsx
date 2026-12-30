import { AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ClaudeTool, type ClaudeToolGroup } from "@t3tools/contracts/claudeTools";
import * as Schema from "effect/Schema";
import { useGT, useMessages } from "gt-react";
import { ChevronRightIcon, PinIcon, PlugIcon } from "lucide-react";
import { useState } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn } from "../../lib/utils";
import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope } from "../../state/session";
import { useEnvironmentQuery } from "../../state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Switch } from "../ui/switch";

const GROUPS: ReadonlyArray<ClaudeToolGroup> = ["connector", "server", "plugin", "skill"];

const Pins = Schema.Array(Schema.String);
const NO_PINS: typeof Pins.Type = [];

const idOf = (tool: ClaudeTool) => `${tool.group}/${tool.key}`;

const count = (tokens: number) =>
  tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : String(tokens);

const sorted = (tools: ReadonlyArray<ClaudeTool>) =>
  tools.toSorted((a, b) => (b.tokens ?? -1) - (a.tokens ?? -1) || a.name.localeCompare(b.name));

function ToolList({ environmentId }: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const m = useMessages();
  const canWrite = readEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const { data, error, refresh } = useEnvironmentQuery(
    serverEnvironment.claudeTools({ environmentId, input: {} }),
    m,
  );
  const setTool = useAtomCommand(serverEnvironment.setClaudeTool);
  const [pins, setPins] = useLocalStorage("t3code:claude-tool-pins", NO_PINS, Pins);
  const [search, setSearch] = useState("");
  const [unfolded, setUnfolded] = useState<ClaudeToolGroup | null>(null);
  // The switch moves at once; the reading that follows confirms it.
  const [pending, setPending] = useState<Record<string, boolean>>({});

  if (!data) {
    return (
      <p className="p-2 text-muted-foreground">
        {error ? gt`Could not read Claude's settings.` : gt`Reading…`}
      </p>
    );
  }

  const tools = data.tools.map((tool) => ({ ...tool, on: pending[idOf(tool)] ?? tool.on }));
  const total = tools.reduce((sum, tool) => sum + (tool.on ? (tool.tokens ?? 0) : 0), 0);
  const titles: Record<ClaudeToolGroup, string> = {
    connector: gt`Connectors`,
    server: gt`MCP servers`,
    plugin: gt`Plugins`,
    skill: gt`Skills`,
  };
  const kinds: Record<ClaudeToolGroup, string> = {
    connector: gt`connector`,
    server: gt`server`,
    plugin: gt`plugin`,
    skill: gt`skill`,
  };

  const flip = async (tool: ClaudeTool) => {
    if (!canWrite) return;
    const id = idOf(tool);
    const on = !tool.on;
    setPending((current) => ({ ...current, [id]: on }));
    await setTool({ environmentId, input: { group: tool.group, key: tool.key, on } });
    refresh();
    // Left in place until the new reading lands, so the switch does not jump back.
    setTimeout(
      () =>
        setPending((current) => {
          const { [id]: _done, ...rest } = current;
          return rest;
        }),
      3000,
    );
  };

  const needle = search.trim().toLowerCase();
  const pinned = sorted(tools.filter((tool) => pins.includes(idOf(tool))));
  const active = sorted(tools.filter((tool) => tool.on && !pins.includes(idOf(tool))));
  const found = needle
    ? sorted(tools.filter((tool) => tool.name.toLowerCase().includes(needle)))
    : [];

  const row = (tool: ClaudeTool) => {
    const id = idOf(tool);
    const isPinned = pins.includes(id);
    return (
      <li key={id} className="group flex items-center gap-2 rounded-sm px-2 hover:bg-accent">
        <button
          type="button"
          className="flex min-w-0 flex-1 cursor-pointer items-baseline gap-1.5 py-1.5 text-left"
          onClick={() => void flip(tool)}
        >
          <span className="truncate">{tool.name}</span>
          <span className="shrink-0 text-muted-foreground">{kinds[tool.group]}</span>
          <span className="ms-auto shrink-0 text-muted-foreground tabular-nums">
            {tool.tokens === null ? "–" : count(tool.tokens)}
          </span>
        </button>
        <span
          className={cn(
            !isPinned && "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100",
          )}
        >
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={
              isPinned ? gt`Unpin ${{ name: tool.name }}` : gt`Pin ${{ name: tool.name }}`
            }
            aria-pressed={isPinned}
            onClick={() =>
              setPins((current) =>
                current.includes(id) ? current.filter((pin) => pin !== id) : [...current, id],
              )
            }
          >
            <PinIcon className={cn(isPinned && "fill-current text-primary")} />
          </Button>
        </span>
        <Switch
          size="sm"
          checked={tool.on}
          disabled={!canWrite}
          aria-label={tool.name}
          onCheckedChange={() => void flip(tool)}
        />
      </li>
    );
  };

  const section = (title: string, rows: ReadonlyArray<ClaudeTool>) =>
    rows.length === 0 ? null : (
      <section>
        <h3 className="px-2 pt-2 pb-0.5 text-muted-foreground uppercase">{title}</h3>
        <ul>{rows.map(row)}</ul>
      </section>
    );

  return (
    <div className="flex w-80 flex-col text-xs">
      <Input
        autoFocus
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        onKeyDown={(event) => {
          const first = found[0];
          if (event.key === "Enter" && first) void flip(first);
        }}
        placeholder={gt`Search, Enter to switch`}
        aria-label={gt`Search`}
      />
      <p className="px-2 pt-2 text-muted-foreground">
        {gt`About ${{ tokens: count(total) }} tokens in every new chat.`}
      </p>
      <div className="max-h-[60vh] overflow-y-auto">
        {needle ? (
          <ul className="pt-1">{found.map(row)}</ul>
        ) : (
          <>
            {section(gt`Pinned`, pinned)}
            {section(gt`On`, active)}
            <div className="mt-2 border-t pt-1">
              {GROUPS.map((group) => {
                const off = sorted(tools.filter((tool) => tool.group === group && !tool.on));
                if (off.length === 0) return null;
                const open = unfolded === group;
                return (
                  <section key={group}>
                    <button
                      type="button"
                      className="flex w-full cursor-pointer items-center gap-1 rounded-sm px-2 py-1.5 text-muted-foreground hover:bg-accent"
                      aria-expanded={open}
                      onClick={() => setUnfolded(open ? null : group)}
                    >
                      <ChevronRightIcon className={cn("size-3.5", open && "rotate-90")} />
                      {titles[group]}
                      <span className="ms-auto tabular-nums">{gt`${{ count: off.length }} off`}</span>
                    </button>
                    {open ? <ul>{off.map(row)}</ul> : null}
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Claude's connectors, MCP servers, plugins and skills: what each costs, its switch and its pin. */
export function ClaudeToolsButton({ environmentId }: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const m = useMessages();
  // Read ahead, so the list is there when the button is pressed.
  useEnvironmentQuery(serverEnvironment.claudeTools({ environmentId, input: {} }), m);
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost-muted"
            size="icon-xs"
            className="[-webkit-app-region:no-drag]"
            aria-label={gt`Claude's tools`}
          />
        }
      >
        <PlugIcon />
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="end">
        <ToolList environmentId={environmentId} />
      </PopoverPopup>
    </Popover>
  );
}
