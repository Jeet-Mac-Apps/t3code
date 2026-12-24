import { describe, expect, it } from "vite-plus/test";

import { isNewerRelease, topChanges } from "./latestRelease";

describe("latest release", () => {
  it("compares versions by number", () => {
    expect(isNewerRelease("0.1.18", "0.1.17")).toBe(true);
    expect(isNewerRelease("0.2.0", "0.1.99")).toBe(true);
    expect(isNewerRelease("0.1.17", "0.1.17")).toBe(false);
    expect(isNewerRelease("0.1.9", "0.1.17")).toBe(false);
  });
  it("takes three bullets without markdown", () => {
    expect(topChanges("Title\n\n- **A.** one\n- b\n- c\n- d")).toEqual(["A. one", "b", "c"]);
  });
});
