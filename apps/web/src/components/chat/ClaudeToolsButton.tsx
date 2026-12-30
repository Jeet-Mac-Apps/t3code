import { AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ClaudeTool, type ClaudeToolGroup } from "@t3tools/contracts/claudeTools";
import { useGT, useMessages } from "gt-react";
import { PlugIcon } from "lucide-react";
import { useState } from "react";

import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope } from "../../state/session";
import { useEnvironmentQuery } from "../../state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import { Switch } from "../ui/switch";

type Order = "size" | "name" | "on";

const GROUPS: ReadonlyArray<ClaudeToolGroup> = ["connector", "server", "plugin", "skill"];

const COMPARE: Record<Order, (a: ClaudeTool, b: ClaudeTool) => number> = {
  size: (a, b) => (b.tokens ?? -1) - (a.tokens ?? -1),
  name: () => 0,
  on: (a, b) => Number(b.on) - Number(a.on),
};

const count = (tokens: number) =>
  tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : String(tokens);

const sum = (tools: ReadonlyArray<ClaudeTool>) =>
  tools.reduce((total, tool) => total + (tool.on ? (tool.tokens ?? 0) : 0), 0);

function ToolList({ environmentId }: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const m = useMessages();
  const canWrite = readEnvironmentScope(environmentId, AuthSettingsWriteScope);
  const { data, error, refresh } = useEnvironmentQuery(
    serverEnvironment.claudeTools({ environmentId, input: {} }),
    m,
  );
  const setTool = useAtomCommand(serverEnvironment.setClaudeTool);
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState<Order>("size");
  // The switch moves at once; the reading that follows confirms it.
  const [pending, setPending] = useState<Record<string, boolean>>({});

  if (!data) {
    return (
      <p className="py-2 text-muted-foreground">
        {error ? gt`Could not read Claude's settings.` : gt`Reading…`}
      </p>
    );
  }

  const tools = data.tools.map((tool) => ({
    ...tool,
    on: pending[`${tool.group}/${tool.key}`] ?? tool.on,
  }));
  const needle = search.trim().toLowerCase();
  const largest = Math.max(1, ...tools.map((tool) => tool.tokens ?? 0));
  const titles: Record<ClaudeToolGroup, string> = {
    connector: gt`Connectors`,
    server: gt`MCP servers`,
    plugin: gt`Plugins`,
    skill: gt`Skills`,
  };
  const orders: ReadonlyArray<readonly [Order, string]> = [
    ["size", gt`Tokens`],
    ["name", gt`Name`],
    ["on", gt`On first`],
  ];

  const flip = async (tool: ClaudeTool, on: boolean) => {
    const id = `${tool.group}/${tool.key}`;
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

  return (
    <div className="flex flex-col gap-2">
      <p>
        {gt`About ${{ tokens: count(sum(tools)) }} tokens in every new chat. Changes apply to new chats.`}
      </p>
      <Input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={gt`Search`}
        aria-label={gt`Search`}
      />
      <div className="flex gap-1">
        {orders.map(([value, label]) => (
          <Button
            key={value}
            size="xs"
            variant={order === value ? "secondary" : "ghost-muted"}
            onClick={() => setOrder(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      {GROUPS.map((group) => {
        const all = tools.filter((tool) => tool.group === group);
        const shown = all
          .filter((tool) => tool.name.toLowerCase().includes(needle))
          .toSorted((a, b) => COMPARE[order](a, b) || a.name.localeCompare(b.name));
        if (shown.length === 0) return null;
        return (
          <section key={group}>
            <h3 className="sticky top-0 z-10 flex justify-between bg-popover py-1 text-muted-foreground uppercase">
              <span>{titles[group]}</span>
              <span className="tabular-nums">
                {all.filter((tool) => tool.on).length}/{all.length} · {count(sum(all))}
              </span>
            </h3>
            <ul>
              {shown.map((tool) => (
                <li key={tool.key} className="flex items-center gap-2 py-1.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{tool.name}</span>
                    <span className="block h-0.5">
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: `${((tool.tokens ?? 0) / largest) * 100}%` }}
                      />
                    </span>
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {tool.tokens === null ? "–" : count(tool.tokens)}
                  </span>
                  <Switch
                    size="sm"
                    checked={tool.on}
                    disabled={!canWrite}
                    aria-label={tool.name}
                    onCheckedChange={(on) => void flip(tool, on)}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Claude's connectors, MCP servers, plugins and skills: what each costs, and its switch. */
export function ClaudeToolsButton({ environmentId }: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost-muted"
        size="icon-xs"
        className="[-webkit-app-region:no-drag]"
        aria-label={gt`Claude's tools`}
        title={gt`Claude's tools`}
        onClick={() => setOpen(true)}
      >
        <PlugIcon />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetPopup side="right" className="max-w-96">
          <SheetHeader>
            <SheetTitle>{gt`Claude's tools`}</SheetTitle>
          </SheetHeader>
          <div className="min-h-0 overflow-y-auto px-6 pb-6 text-xs">
            {open ? <ToolList environmentId={environmentId} /> : null}
          </div>
        </SheetPopup>
      </Sheet>
    </>
  );
}
