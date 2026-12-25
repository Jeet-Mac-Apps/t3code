import { assert, describe, it } from "vite-plus/test";

import { RECENT_THREAD_LIMIT, recentThreadList } from "./recentThreadVisits.logic";

describe("recentThreadList", () => {
  it("lists only visited threads that are still visible", () => {
    assert.deepEqual(recentThreadList(["c", "b", "a"], new Set(["a", "c", "d"])), ["c", "a"]);
  });

  it("cuts visits at the limit", () => {
    const visits = Array.from({ length: RECENT_THREAD_LIMIT + 1 }, (_, index) => `v${index}`);
    assert.deepEqual(
      recentThreadList(visits, new Set(visits)),
      visits.slice(0, RECENT_THREAD_LIMIT),
    );
  });
});
