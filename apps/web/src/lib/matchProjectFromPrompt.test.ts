import { describe, expect, it } from "vite-plus/test";

import { matchProjectFromPrompt } from "./matchProjectFromPrompt";

const apps = { title: "Mac Apps", trackedFolders: [{ name: "Scribe" }, { name: "Fuel" }] };
const build = { title: "aibuildathon" };
const plan = { title: "aibuildathon-plan" };
const all = [apps, build, plan];

describe("matchProjectFromPrompt", () => {
  it("matches a tracked folder or a title as a whole word", () => {
    expect(matchProjectFromPrompt("fix the Scribe hotkey", all)).toBe(apps);
    expect(matchProjectFromPrompt("in mac apps, tidy up", all)).toBe(apps);
  });
  it("leaves a chat alone on no match, a partial word or two projects", () => {
    expect(matchProjectFromPrompt("refuel the car", all)).toBeNull();
    expect(matchProjectFromPrompt("Scribe for aibuildathon", all)).toBeNull();
  });
});
