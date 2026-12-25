import type { AgentPriority, PerformancePriority, ResponseStreamingMode } from "@t3tools/contracts";

/** What the five steps of the performance slider change, from most frugal to fastest. */
export interface TierPlan {
  readonly agent: AgentPriority;
  /** Frames a second of the background scene. 0 holds one still picture, null hides it. */
  readonly scene: number | null;
  readonly blur: boolean;
  readonly motion: boolean;
  readonly streaming: ResponseStreamingMode;
  /** Seconds between automatic git fetches; 0 never fetches. */
  readonly gitFetch: number;
  readonly healthMinutes: number;
  readonly pauseOnBattery: boolean;
}

export const TIER_COUNT = 5;
/** On battery the slider stops here. */
export const BATTERY_MAX_TIER = 2;

type Column<Key extends keyof TierPlan> = readonly [
  TierPlan[Key],
  TierPlan[Key],
  TierPlan[Key],
  TierPlan[Key],
  TierPlan[Key],
];
type Table = { readonly [Key in keyof TierPlan]: Column<Key> };

const EQUAL: Table = {
  agent: ["background", "utility", "utility", "normal", "normal"],
  scene: [null, 0, 5, 10, 30],
  blur: [false, false, true, true, true],
  motion: [false, true, true, true, true],
  streaming: ["turn", "turn", "paragraph", "paragraph", "paragraph"],
  gitFetch: [0, 0, 300, 180, 30],
  healthMinutes: [15, 15, 10, 5, 1],
  pauseOnBattery: [true, true, false, false, false],
};

// Performance keeps agents at full speed and saves on looks. Quality keeps the looks and
// saves on agents and background checks.
const TABLES: Record<PerformancePriority, Table> = {
  equal: EQUAL,
  performance: {
    ...EQUAL,
    agent: ["normal", "normal", "normal", "normal", "normal"],
    scene: [null, 0, 5, 10, 30],
    blur: [false, false, false, true, true],
  },
  quality: {
    ...EQUAL,
    agent: ["background", "utility", "utility", "normal", "normal"],
    scene: [0, 5, 10, 10, 30],
    blur: [true, true, true, true, true],
    motion: [true, true, true, true, true],
    streaming: ["paragraph", "paragraph", "paragraph", "paragraph", "paragraph"],
  },
};

export function tierPlan(priority: PerformancePriority, tier: number): TierPlan {
  const table = TABLES[priority];
  const at = Math.min(Math.max(Math.round(tier), 1), TIER_COUNT) - 1;
  return {
    agent: table.agent[at]!,
    scene: table.scene[at]!,
    blur: table.blur[at]!,
    motion: table.motion[at]!,
    streaming: table.streaming[at]!,
    gitFetch: table.gitFetch[at]!,
    healthMinutes: table.healthMinutes[at]!,
    pauseOnBattery: table.pauseOnBattery[at]!,
  };
}

export const effectiveTier = (tier: number, onBattery: boolean) =>
  onBattery ? Math.min(tier, BATTERY_MAX_TIER) : tier;

/**
 * Rough figures for the slider. Agent numbers come from one measured code check (low priority:
 * 0.66x energy, 2.5x time; efficiency cores: 0.52x, 5x). App power starts from a measured
 * 275 mW; the share of each visual is a guess.
 */
export function estimate(plan: TierPlan) {
  const agent = {
    normal: { energy: 100, time: 1, heat: 3 },
    utility: { energy: 66, time: 2.5, heat: 2 },
    background: { energy: 52, time: 5, heat: 1 },
  }[plan.agent];
  const scene = plan.scene === null || plan.scene === 0 ? 0 : 20 + plan.scene * 3;
  const appMilliwatts = Math.round(
    160 +
      scene +
      (plan.blur ? 40 : 0) +
      (plan.motion ? 25 : 0) +
      (plan.streaming === "turn" ? 0 : 25),
  );
  return {
    agentEnergy: agent.energy,
    agentTime: agent.time,
    heat: agent.heat,
    appMilliwatts,
    graphicsMemory: plan.blur ? 310 : 200,
  };
}
