import {
  AuthEnvironmentMaintainScope,
  type EnvironmentId,
  type ServerProcessDiagnosticsEntry,
} from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react";
import { GaugeIcon, LeafIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "../../hooks/useSettings";
import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope } from "../../state/session";
import { useEnvironmentQuery } from "../../state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

const BUSY_CPU_PERCENT = 30;
const BIG_MEMORY_BYTES = 500 * 1024 * 1024;

interface Row {
  readonly entry: ServerProcessDiagnosticsEntry;
  readonly cpu: number;
  readonly bytes: number;
}

/** One row per direct child of the server, with everything it spawned added into it. */
function groupProcesses(processes: ReadonlyArray<ServerProcessDiagnosticsEntry>): Row[] {
  const byPid = new Map(processes.map((entry) => [entry.pid, entry]));
  const total = (entry: ServerProcessDiagnosticsEntry): { cpu: number; bytes: number } =>
    entry.childPids.reduce(
      (sum, pid) => {
        const child = byPid.get(pid);
        if (!child) return sum;
        const inner = total(child);
        return { cpu: sum.cpu + inner.cpu, bytes: sum.bytes + inner.bytes };
      },
      { cpu: entry.cpuPercent, bytes: entry.rssBytes },
    );
  return processes
    .filter((entry) => !byPid.has(entry.ppid))
    .map((entry) => ({ entry, ...total(entry) }))
    .toSorted((a, b) => b.cpu - a.cpu || b.bytes - a.bytes);
}

function ProcessList({ environmentId }: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const m = useMessages();
  const canAct = readEnvironmentScope(environmentId, AuthEnvironmentMaintainScope);
  const { data, refresh } = useEnvironmentQuery(
    serverEnvironment.processDiagnostics({ environmentId, input: {} }),
    m,
  );
  const signalProcess = useAtomCommand(serverEnvironment.signalProcess);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer that re-reads live process load while the list is open
  useEffect(() => {
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, [refresh]);

  if (!data) return <p className="px-1 py-2 text-muted-foreground">{gt`Measuring…`}</p>;

  const describe = (entry: ServerProcessDiagnosticsEntry) => {
    const command = entry.command;
    if (entry.threadTitle)
      return { name: entry.threadTitle, stop: gt`Reopens on your next message` };
    if (/(^|\/)claude(\s|$)/.test(command)) {
      return { name: gt`Claude chat`, stop: gt`Reopens on your next message` };
    }
    if (command.includes("cloudflared")) {
      return { name: gt`Remote access tunnel`, stop: gt`Ends access from your other devices` };
    }
    if (command.includes("resource-monitor")) {
      return { name: gt`Usage monitor`, stop: gt`Turns off these readings` };
    }
    if (/(^|\/)(zsh|bash|fish)(\s|$)/.test(command)) {
      return { name: gt`Terminal`, stop: gt`Ends what runs in it` };
    }
    return {
      name: command.split(" ")[0]!.split("/").at(-1)!,
      stop: gt`Ends this process`,
    };
  };

  return (
    <ul className="flex max-h-80 flex-col overflow-y-auto">
      {groupProcesses(data.processes).map(({ entry, cpu, bytes }) => {
        const { name, stop } = describe(entry);
        const heavy = cpu >= BUSY_CPU_PERCENT || bytes >= BIG_MEMORY_BYTES;
        const percent = Math.round(cpu);
        const megabytes = Math.round(bytes / 1024 / 1024);
        return (
          <li key={entry.pid} className="flex items-center gap-2 px-1 py-1.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate">{name}</span>
              <span className="block truncate text-muted-foreground">
                {heavy ? gt`Heavy: stop it if you are not using it` : stop}
              </span>
            </span>
            <span className={heavy ? "tabular-nums text-warning" : "tabular-nums"}>
              {percent}% · {megabytes} MB
            </span>
            <Button
              variant="ghost-muted"
              size="icon-xs"
              disabled={!canAct}
              aria-label={gt`Stop ${{ name }}`}
              onClick={() =>
                void signalProcess({
                  environmentId,
                  input: { pid: entry.pid, startTimeMs: entry.startTimeMs, signal: "SIGKILL" },
                }).then(refresh)
              }
            >
              <XIcon />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

/** What this machine is spending on T3 Code, and what can be switched off. */
export function PerformanceButton({ environmentId }: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const activity = useEnvironmentSettings(environmentId, (settings) => settings.backgroundActivity);
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  const saving = activity.profile === "battery-saver";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost-muted"
            size="icon-xs"
            className="[-webkit-app-region:no-drag]"
            aria-label={gt`Performance`}
          />
        }
      >
        <GaugeIcon />
      </PopoverTrigger>
      <PopoverPopup side="bottom" align="end">
        <div className="flex w-80 flex-col gap-2 text-xs">
          <Button
            variant={saving ? "default" : "outline"}
            size="sm"
            aria-pressed={saving}
            onClick={() =>
              updateSettings({
                backgroundActivity: {
                  schemaVersion: 1,
                  profile: saving ? "balanced" : "battery-saver",
                  overrides: {},
                },
              })
            }
          >
            <LeafIcon />
            {saving ? gt`Power saving is on` : gt`Turn on power saving`}
          </Button>
          <p className="px-1 text-muted-foreground">
            {gt`Power saving stops automatic git fetching, checks Claude's status only every 15 minutes, and pauses background work on battery. The look and your chats stay the same. CPU and network use drop a little; memory and GPU do not change.`}
          </p>
          {open ? <ProcessList environmentId={environmentId} /> : null}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
