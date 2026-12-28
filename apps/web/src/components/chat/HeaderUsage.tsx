import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProvider } from "@t3tools/contracts/server";
import * as Atom from "effect/reactivity/Atom";
import { useGT } from "gt-react";
import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";

import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { cn } from "../../lib/utils";
import { toastManager } from "../ui/toast";

const noProviders = Atom.make<ReadonlyArray<ServerProvider> | null>(null);

function Meter(props: { label: string; percent: number; resetsAt: string | undefined }) {
  const gt = useGT();
  const used = Math.round(props.percent);
  const at = props.resetsAt
    ? new Date(props.resetsAt).toLocaleString([], {
        weekday: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;
  const detail = at ? gt`${{ used }}% used, resets ${{ at }}` : gt`${{ used }}% used`;
  return (
    <span
      className="flex items-center justify-end gap-1.5"
      role="meter"
      aria-label={props.label}
      aria-valuenow={used}
      aria-valuetext={detail}
    >
      {at ? (
        <span className="text-muted-foreground opacity-0 transition-opacity duration-300 group-hover/usage:opacity-100">
          {at}
        </span>
      ) : null}
      <span className="w-7 text-muted-foreground">{props.label}</span>
      <span className="h-1 w-16 overflow-hidden rounded-full bg-foreground/15">
        <span
          className="block h-full rounded-full bg-foreground data-hot:bg-destructive"
          data-hot={used >= 85 || undefined}
          style={{ width: `${used}%` }}
        />
      </span>
      <span className="w-8 tabular-nums">{used}%</span>
    </span>
  );
}

/** Claude's 5-hour and weekly usage, at the header's right end. */
export function HeaderUsage(props: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const providers = useAtomValue(
    serverEnvironment.providersValueAtom(props.environmentId) ?? noProviders,
  );
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    const result = await refreshProviders({
      environmentId: props.environmentId,
      input: { limitsOnly: true, fresh: true },
    });
    setRefreshing(false);
    if (result._tag === "Failure") {
      toastManager.add({ type: "error", title: gt`Could not refresh usage` });
    }
  };
  const limits = providers?.find(
    (provider) => provider.driver === "claudeAgent" && provider.usageLimits,
  )?.usageLimits;
  const windows = limits?.windows;
  if (!windows) return null;
  const pick = (kind: "session" | "weekly") =>
    windows.find((window) => window.kind === kind && !window.modelIds);
  const session = pick("session");
  const weekly = pick("weekly");
  if (!session && !weekly) return null;
  return (
    <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">
      <div className="group/usage flex flex-col justify-center gap-1 text-3xs leading-3">
        {session ? (
          <Meter label={gt`5h`} percent={session.usedPercent} resetsAt={session.resetsAt} />
        ) : null}
        {weekly ? (
          <Meter label={gt`Week`} percent={weekly.usedPercent} resetsAt={weekly.resetsAt} />
        ) : null}
      </div>
      <button
        type="button"
        className="flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        aria-label={gt`Refresh usage`}
        aria-busy={refreshing}
        onClick={() => void refresh()}
      >
        {/* A new check time remounts the icon, so a refresh made in the background turns it too. */}
        <RefreshCwIcon
          key={limits?.checkedAt}
          className={cn(
            "size-3.5 motion-reduce:animate-none",
            refreshing ? "animate-spin" : "animate-spin-once",
          )}
        />
      </button>
    </div>
  );
}
