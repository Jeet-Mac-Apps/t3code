import { describe, expect, it } from "vite-plus/test";

import { effectiveTier, tierPlan } from "./performanceTiers";

describe("performance tiers", () => {
  it.each(["performance", "equal", "quality"] as const)(
    "changes something real at every %s step",
    (priority) => {
      for (let tier = 1; tier < 5; tier++) {
        expect(tierPlan(priority, tier + 1)).not.toEqual(tierPlan(priority, tier));
      }
    },
  );

  it("stops at the second step on battery", () => {
    expect(effectiveTier(5, true)).toBe(2);
    expect(effectiveTier(5, false)).toBe(5);
    expect(effectiveTier(1, true)).toBe(1);
  });
});
