import { describe, expect, it } from "vite-plus/test";

import { arrangeChats, type ChatArrangement, moveChat } from "./chatArrangement";

const none: ChatArrangement = { order: [], parents: {} };
const keys = ["a", "b", "c"];
const shape = (arrangement: ChatArrangement) =>
  arrangeChats(keys, arrangement).map((row) => `${"-".repeat(row.depth)}${row.key}`);

describe("chat arrangement", () => {
  it("reorders", () => {
    expect(shape(moveChat(keys, none, "c", "a", "before"))).toEqual(["c", "a", "b"]);
    expect(shape(moveChat(keys, none, "a", "c", "after"))).toEqual(["b", "c", "a"]);
  });

  it("nests, and unnests when dropped beside a top-level chat", () => {
    const nested = moveChat(keys, none, "c", "a", "into");
    expect(shape(nested)).toEqual(["a", "-c", "b"]);
    expect(shape(moveChat(keys, nested, "c", "b", "after"))).toEqual(["a", "b", "c"]);
  });

  it("refuses to nest a chat inside itself", () => {
    const nested = moveChat(keys, none, "b", "a", "into");
    expect(moveChat(keys, nested, "a", "b", "into")).toBe(nested);
    expect(moveChat(keys, nested, "a", "a", "into")).toBe(nested);
  });

  it("keeps a child visible when its parent is elsewhere", () => {
    expect(arrangeChats(["b"], { order: [], parents: { b: "a" } })).toEqual([
      { key: "b", depth: 0 },
    ]);
  });
});
