import type { ClientSettings, ServerSettings } from "@t3tools/contracts/settings";
import * as Duration from "effect/Duration";

type Look = Pick<
  ClientSettings,
  "performanceSceneFps" | "performanceIdleSeconds" | "performanceBlur" | "performanceMotion"
>;
type Work = Pick<
  ServerSettings,
  "agentPriority" | "agentChangedFilesOnly" | "agentOneHeavyCommand" | "responseStreamingMode"
>;

const background = (gitSeconds: number, healthMinutes: number, pauseWhenOnBattery: boolean) => ({
  schemaVersion: 1 as const,
  profile: "custom" as const,
  baseProfile: "balanced" as const,
  overrides: {
    automaticGitFetchInterval: Duration.seconds(gitSeconds),
    providerHealthRefreshInterval: Duration.minutes(healthMinutes),
    pauseWhenOnBattery,
  },
});

/** One press sets every control; each stays adjustable afterwards. */
export const PERFORMANCE_PRESETS = {
  efficiency: {
    performanceSceneFps: -1,
    performanceIdleSeconds: 30,
    performanceBlur: false,
    performanceMotion: "off",
    agentPriority: "background",
    agentChangedFilesOnly: true,
    agentOneHeavyCommand: true,
    responseStreamingMode: "turn",
    backgroundActivity: background(0, 15, true),
  },
  balanced: {
    performanceSceneFps: 10,
    performanceIdleSeconds: 60,
    performanceBlur: true,
    performanceMotion: "reduced",
    agentPriority: "utility",
    agentChangedFilesOnly: true,
    agentOneHeavyCommand: true,
    responseStreamingMode: "paragraph",
    backgroundActivity: background(180, 5, false),
  },
  speed: {
    performanceSceneFps: 30,
    performanceIdleSeconds: 0,
    performanceBlur: true,
    performanceMotion: "full",
    agentPriority: "normal",
    agentChangedFilesOnly: false,
    agentOneHeavyCommand: false,
    responseStreamingMode: "paragraph",
    backgroundActivity: background(30, 1, false),
  },
} as const satisfies Record<string, Look & Work & { backgroundActivity: unknown }>;
