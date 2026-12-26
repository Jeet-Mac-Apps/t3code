import { describe, expect, it } from "vite-plus/test";

import { appOfChat } from "./appOfChat";

const projects = ["No project", "Mac Apps", "Scribe", "Alfred"].map((title) => ({
  id: title,
  title,
}));
const app = (projectId: string, title: string) => appOfChat({ projectId, title }, projects)?.title;

describe("appOfChat", () => {
  it("uses the chat's own app project", () => expect(app("Alfred", "Scribe fix")).toBe("Alfred"));
  it("reads the app from the title of a shared-project chat", () =>
    expect(app("Mac Apps", "Scribe 4")).toBe("Scribe"));
  it("matches whole words only", () => expect(app("No project", "Scribes")).toBeUndefined());
});
