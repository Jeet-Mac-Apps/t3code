import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { resolveBackgroundActivitySettings } from "@t3tools/shared/backgroundActivitySettings";
import * as Duration from "effect/Duration";
import { useGT } from "gt-react";
import { Undo2Icon } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";

import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { PERFORMANCE_PRESETS } from "../../performancePresets";
import { Switch } from "../ui/switch";

function Choice<Value extends string | number>(props: {
  label: string;
  note?: string;
  value: Value;
  options: ReadonlyArray<readonly [Value, string]>;
  onChange: (value: Value) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 font-medium">{props.label}</legend>
      <div className="flex gap-1">
        {props.options.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={props.value === value}
            className={cn(
              "min-w-0 flex-1 rounded-md border border-border py-1",
              props.value === value && "bg-primary text-primary-foreground",
            )}
            onClick={() => props.onChange(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {props.note ? <span className="text-muted-foreground">{props.note}</span> : null}
    </fieldset>
  );
}

function Toggle(props: {
  label: string;
  note: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span>
        <span className="block font-medium">{props.label}</span>
        <span className="block text-muted-foreground">{props.note}</span>
      </span>
      <Switch aria-label={props.label} checked={props.checked} onCheckedChange={props.onChange} />
    </div>
  );
}

export function PerformancePresetButtons({
  environmentId,
  onApply,
}: {
  environmentId: EnvironmentId;
  /** Takes the preset instead of saving it directly, so the caller can offer undo. */
  onApply?: (preset: (typeof PERFORMANCE_PRESETS)[keyof typeof PERFORMANCE_PRESETS]) => void;
}) {
  const gt = useGT();
  const update = useUpdateEnvironmentSettings(environmentId);
  const presets = [
    ["efficiency", gt`Ultra efficiency`],
    ["balanced", gt`Balanced`],
    ["speed", gt`Speed`],
  ] as const;
  return (
    <div className="flex gap-1">
      {presets.map(([key, label]) => (
        <button
          key={key}
          type="button"
          className="flex-1 rounded-md border border-border py-1 hover:bg-accent"
          onClick={() => (onApply ?? update)(PERFORMANCE_PRESETS[key])}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function PerformanceControls({ environmentId }: { environmentId: EnvironmentId }) {
  const gt = useGT();
  const settings = useEnvironmentSettings(environmentId, (all) => all);
  const save = useUpdateEnvironmentSettings(environmentId);
  /** What each change replaced, newest last. */
  const [history, setHistory] = useState<ReadonlyArray<Parameters<typeof save>[0]>>([]);
  const update = (patch: Parameters<typeof save>[0]) => {
    const before = Object.fromEntries(
      Object.keys(patch).map((key) => [key, settings[key as keyof typeof settings]]),
    ) as Parameters<typeof save>[0];
    setHistory((entries) => [...entries, before]);
    save(patch);
  };
  const undo = () => {
    const last = history.at(-1);
    if (!last) return;
    setHistory(history.slice(0, -1));
    save(last);
  };
  const undoKey = useEffectEvent((event: KeyboardEvent) => {
    if (!event.metaKey || event.shiftKey || event.key.toLowerCase() !== "z") return;
    if (history.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    undo();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Cmd+Z while the controls are open
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => undoKey(event);
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
  const background = resolveBackgroundActivitySettings(settings.backgroundActivity);
  const gitSeconds = Duration.toSeconds(background.automaticGitFetchInterval);
  const healthMinutes = Duration.toMinutes(background.providerHealthRefreshInterval);
  const setBackground = (override: {
    automaticGitFetchInterval?: Duration.Duration;
    providerHealthRefreshInterval?: Duration.Duration;
    pauseWhenOnBattery?: boolean;
  }) =>
    update({
      backgroundActivity: {
        schemaVersion: 1,
        profile: "custom",
        baseProfile: background.profile,
        overrides: {
          ...(settings.backgroundActivity.profile === "custom"
            ? settings.backgroundActivity.overrides
            : {}),
          ...override,
        },
      },
    });

  return (
    <div className="flex flex-col gap-4">
      <PerformancePresetButtons environmentId={environmentId} onApply={update} />
      <button
        type="button"
        disabled={history.length === 0}
        onClick={undo}
        className="flex items-center justify-center gap-1.5 rounded-md border border-border py-1 hover:bg-accent disabled:opacity-40 disabled:hover:bg-transparent"
      >
        <Undo2Icon aria-hidden className="size-3.5" />
        {gt`Undo (⌘Z)`}
      </button>
      <h3 className="text-muted-foreground uppercase">{gt`Agents`}</h3>
      <Toggle
        label={gt`Check only changed files`}
        note={gt`Measured: 1 s and 0.2 GB, instead of 23 s and 10 GB for the whole project.`}
        checked={settings.agentChangedFilesOnly}
        onChange={(agentChangedFilesOnly) => update({ agentChangedFilesOnly })}
      />
      <Toggle
        label={gt`One heavy command at a time`}
        note={gt`Builds and test suites wait for each other across chats.`}
        checked={settings.agentOneHeavyCommand}
        onChange={(agentOneHeavyCommand) => update({ agentOneHeavyCommand })}
      />
      <Choice
        label={gt`Processor priority`}
        note={gt`Measured on one check: Low uses a third less energy at 2.5x the time, Saver half at 5x.`}
        value={settings.agentPriority}
        options={[
          ["normal", gt`Full`],
          ["utility", gt`Low`],
          ["background", gt`Saver`],
        ]}
        onChange={(agentPriority) => update({ agentPriority })}
      />
      <h3 className="text-muted-foreground uppercase">{gt`Screen`}</h3>
      <Choice
        label={gt`Background frames per second`}
        value={settings.performanceSceneFps}
        options={[
          [-1, gt`Off`],
          [0, gt`Still`],
          [5, "5"],
          [10, "10"],
          [20, "20"],
          [30, "30"],
        ]}
        onChange={(performanceSceneFps) => update({ performanceSceneFps })}
      />
      <Choice
        label={gt`Pause background after no input`}
        value={settings.performanceIdleSeconds}
        options={[
          [30, gt`30 s`],
          [60, gt`1 min`],
          [300, gt`5 min`],
          [0, gt`Never`],
        ]}
        onChange={(performanceIdleSeconds) => update({ performanceIdleSeconds })}
      />
      <Toggle
        label={gt`Glass blur`}
        note={gt`Frosted panels. Uses some graphics power and memory.`}
        checked={settings.performanceBlur}
        onChange={(performanceBlur) => update({ performanceBlur })}
      />
      <Choice
        label={gt`Animations`}
        note={gt`Reduced drops transitions. Off also stops spinners.`}
        value={settings.performanceMotion}
        options={[
          ["full", gt`Full`],
          ["reduced", gt`Reduced`],
          ["off", gt`Off`],
        ]}
        onChange={(performanceMotion) => update({ performanceMotion })}
      />
      <Choice
        label={gt`Replies appear`}
        value={settings.responseStreamingMode}
        options={[
          ["paragraph", gt`By paragraph`],
          ["turn", gt`When finished`],
        ]}
        onChange={(responseStreamingMode) => update({ responseStreamingMode })}
      />
      <h3 className="text-muted-foreground uppercase">{gt`Background`}</h3>
      <Choice
        label={gt`Check git for changes`}
        value={gitSeconds}
        options={[
          [0, gt`Off`],
          [30, gt`30 s`],
          [180, gt`3 min`],
          [300, gt`5 min`],
        ]}
        onChange={(seconds) =>
          setBackground({ automaticGitFetchInterval: Duration.seconds(seconds) })
        }
      />
      <Choice
        label={gt`Check agent status`}
        value={healthMinutes}
        options={[
          [1, gt`1 min`],
          [5, gt`5 min`],
          [15, gt`15 min`],
        ]}
        onChange={(minutes) =>
          setBackground({ providerHealthRefreshInterval: Duration.minutes(minutes) })
        }
      />
      <Toggle
        label={gt`Pause background work on battery`}
        note={gt`Holds checks until the charger is back.`}
        checked={background.pauseWhenOnBattery}
        onChange={(pauseWhenOnBattery) => setBackground({ pauseWhenOnBattery })}
      />
      <p className="text-muted-foreground">
        {gt`Agent settings apply to new Claude sessions only.`}
      </p>
    </div>
  );
}
