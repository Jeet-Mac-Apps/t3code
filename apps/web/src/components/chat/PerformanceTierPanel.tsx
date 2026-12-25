import { useGT } from "gt-react";

import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { BATTERY_MAX_TIER, effectiveTier, estimate, tierPlan } from "../../performanceTiers";
import { useOnBattery } from "../PerformanceController";

const COLORS = ["#3ecf7a", "#a3d13f", "#f2c94c", "#f2933c", "#f05d5e"];
const TIERS = [1, 2, 3, 4, 5];

function Bar(props: { label: string; value: string; share: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-muted-foreground">{props.label}</span>
      <span className="h-1.5 flex-1">
        <span
          className="block h-full rounded-full"
          style={{ width: `${Math.round(props.share * 100)}%`, background: props.color }}
        />
      </span>
      <span className="w-20 shrink-0 text-right tabular-nums">{props.value}</span>
    </div>
  );
}

export function PerformanceTierPanel() {
  const gt = useGT();
  const priority = useClientSettings((settings) => settings.performancePriority);
  const chosen = useClientSettings((settings) => settings.performanceTier);
  const onBattery = useOnBattery();
  // Until a step is chosen nothing is changed; the third one is closest to how things run.
  const tier = effectiveTier(chosen ?? 3, onBattery);
  const plan = tierPlan(priority, tier);
  const numbers = estimate(plan);
  const color = COLORS[tier - 1]!;
  const names = [
    gt`Ultra efficiency`,
    gt`Max efficiency`,
    gt`High efficiency`,
    gt`Medium efficiency`,
    gt`Speed`,
  ];
  const priorities = [
    ["performance", gt`Performance`],
    ["equal", gt`Equal`],
    ["quality", gt`Quality`],
  ] as const;
  const agentName = {
    background: gt`Efficiency cores`,
    utility: gt`Low priority`,
    normal: gt`Full speed`,
  }[plan.agent];
  const sceneName =
    plan.scene === null ? gt`Off` : plan.scene === 0 ? gt`Still` : gt`${{ fps: plan.scene }} fps`;
  const onOff = (on: boolean) => (on ? gt`On` : gt`Off`);
  const facts = [
    [gt`Agent work`, agentName],
    [gt`Background scene`, sceneName],
    [gt`Glass blur`, onOff(plan.blur)],
    [gt`Animations`, onOff(plan.motion)],
    [gt`Replies appear`, plan.streaming === "turn" ? gt`When finished` : gt`By paragraph`],
    [
      gt`Git status checks`,
      plan.gitFetch === 0 ? gt`Off` : gt`Every ${{ seconds: plan.gitFetch }} s`,
    ],
  ] as const;

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-1">
        {priorities.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={priority === value}
            className={cn(
              "rounded-md border border-border py-1",
              priority === value && "bg-primary text-primary-foreground",
            )}
            onClick={() =>
              void updateClientSettings({ performancePriority: value, performanceTier: tier })
            }
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <span className="font-medium text-sm" style={{ color }}>
          {names[tier - 1]}
        </span>
        <span className="text-muted-foreground">
          {onBattery
            ? gt`On battery: two steps only`
            : chosen === null
              ? gt`Not applied yet`
              : null}
        </span>
      </div>
      <div className="grid grid-cols-5 gap-1">
        {TIERS.map((step) => {
          const locked = onBattery && step > BATTERY_MAX_TIER;
          return (
            <button
              key={step}
              type="button"
              disabled={locked}
              aria-pressed={step === tier}
              aria-label={names[step - 1]}
              className="h-3 rounded-full disabled:opacity-20"
              style={{
                background: COLORS[step - 1],
                opacity: step <= tier ? 1 : locked ? 0.2 : 0.35,
              }}
              onClick={() => void updateClientSettings({ performanceTier: step })}
            />
          );
        })}
      </div>
      <dl className="grid grid-cols-2 gap-x-3">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-1">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-0.5 border-t border-border pt-2">
        <span className="text-muted-foreground">{gt`Rough estimates, compared with Speed`}</span>
        <Bar
          label={gt`Agent energy`}
          value={`${numbers.agentEnergy}%`}
          share={numbers.agentEnergy / 100}
          color={color}
        />
        <Bar
          label={gt`Agent wait time`}
          value={`${numbers.agentTime}×`}
          share={numbers.agentTime / 5}
          color={color}
        />
        <Bar
          label={gt`App power`}
          value={`~${numbers.appMilliwatts} mW`}
          share={numbers.appMilliwatts / 360}
          color={color}
        />
        <Bar
          label={gt`Graphics memory`}
          value={`~${numbers.graphicsMemory} MB`}
          share={numbers.graphicsMemory / 310}
          color={color}
        />
        <Bar
          label={gt`Heat`}
          value={[gt`Cool`, gt`Warm`, gt`Hot`][numbers.heat - 1]!}
          share={numbers.heat / 3}
          color={color}
        />
      </div>
      <p className="text-muted-foreground">
        {gt`Work quality and reliability are the same at every step. Agent priority applies to new Claude sessions.`}
      </p>
    </div>
  );
}
