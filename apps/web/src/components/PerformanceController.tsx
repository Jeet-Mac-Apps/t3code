import * as Duration from "effect/Duration";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

import { useClientSettings, useUpdatePrimarySettings } from "../hooks/useSettings";
import { effectiveTier, tierPlan } from "../performanceTiers";
import { usePrimaryEnvironmentId } from "../state/environments";

interface Battery extends EventTarget {
  readonly charging: boolean;
}

// One battery object for the window; readers subscribe to it.
let battery: Battery | null = null;
const listeners = new Set<() => void>();
const source = navigator as Navigator & { getBattery?: () => Promise<Battery> };
void source.getBattery?.().then((found) => {
  battery = found;
  const changed = () => listeners.forEach((listener) => listener());
  found.addEventListener("chargingchange", changed);
  changed();
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useOnBattery = () =>
  useSyncExternalStore(subscribe, () => battery?.charging === false);

/** Puts the chosen performance step into effect. Does nothing until one is chosen. */
export function PerformanceController() {
  const priority = useClientSettings((settings) => settings.performancePriority);
  const chosen = useClientSettings((settings) => settings.performanceTier);
  const onBattery = useOnBattery();
  const updateSettings = useUpdatePrimarySettings();
  const tier = chosen === null ? null : effectiveTier(chosen, onBattery);
  const environmentId = usePrimaryEnvironmentId();
  // Not a dependency: the update function changes whenever any environment does.
  const save = useEffectEvent(updateSettings);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes the chosen step to the page and server, once per step so later changes in Settings stay
  useEffect(() => {
    if (tier === null) return;
    const plan = tierPlan(priority, tier);
    const { dataset } = document.documentElement;
    dataset.perfScene = plan.scene === null ? "off" : String(plan.scene);
    dataset.perfBlur = plan.blur ? "on" : "off";
    dataset.perfMotion = plan.motion ? "on" : "off";
    if (environmentId === null) return;
    save({
      agentPriority: plan.agent,
      responseStreamingMode: plan.streaming,
      backgroundActivity: {
        schemaVersion: 1,
        profile: "custom",
        baseProfile: "balanced",
        overrides: {
          automaticGitFetchInterval: Duration.seconds(plan.gitFetch),
          providerHealthRefreshInterval: Duration.minutes(plan.healthMinutes),
          pauseWhenOnBattery: plan.pauseOnBattery,
        },
      },
    });
    // Only a new step applies, so later changes made in Settings stay.
  }, [environmentId, priority, tier]);

  return null;
}
