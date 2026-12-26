import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProvider } from "@t3tools/contracts/server";
import * as Atom from "effect/reactivity/Atom";
import { useGT } from "gt-react";

import { serverEnvironment } from "../../state/server";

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
  const windows = providers?.find(
    (provider) => provider.driver === "claudeAgent" && provider.usageLimits,
  )?.usageLimits?.windows;
  if (!windows) return null;
  const pick = (kind: "session" | "weekly") =>
    windows.find((window) => window.kind === kind && !window.modelIds);
  const session = pick("session");
  const weekly = pick("weekly");
  if (!session && !weekly) return null;
  return (
    <div className="group/usage flex shrink-0 flex-col justify-center gap-1 text-3xs leading-3 [-webkit-app-region:no-drag]">
      {session ? (
        <Meter label={gt`5h`} percent={session.usedPercent} resetsAt={session.resetsAt} />
      ) : null}
      {weekly ? (
        <Meter label={gt`Week`} percent={weekly.usedPercent} resetsAt={weekly.resetsAt} />
      ) : null}
    </div>
  );
}
