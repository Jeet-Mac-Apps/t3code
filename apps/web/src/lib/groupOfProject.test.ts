import { describe, expect, it } from "vite-plus/test";

import { groupOfProject } from "./groupOfProject";

const apps = { id: "g-apps", name: "Apps" };
const exam = { id: "g-exam", name: "Exam" };
const personal = { id: "g-personal", name: "Personal" };
const home = { id: "home", title: "No project", workspaceRoot: "/Users/me" };
const macApps = { id: "mac", title: "Mac Apps", workspaceRoot: "/Users/me/Mac Apps" };
const fuel = { id: "fuel", title: "Fuel", workspaceRoot: "/Users/me/Mac Apps/Fuel" };
const own = { id: "own", title: "personal", workspaceRoot: "/Users/me/Personal" };
const chats = (projectId: string, group: typeof apps | null, count: number) =>
  Array.from({ length: count }, () => ({ projectId, group }));
const threads = [
  ...chats("mac", apps, 5),
  ...chats("mac", exam, 1),
  ...chats("mac", null, 9),
  ...chats("home", apps, 2),
  ...chats("home", exam, 2),
];
const find = (project: typeof fuel, extra: typeof threads = []) =>
  groupOfProject({
    project,
    projects: [home, macApps, fuel, own],
    threads: [...threads, ...extra],
    folders: [personal],
  });

describe("groupOfProject", () => {
  it("uses the group that holds most of the folder's chats", () => {
    expect(find(macApps)).toEqual(apps);
  });
  it("falls back to the folder around it", () => {
    expect(find(fuel)).toEqual(apps);
  });
  it("prefers the folder's own chats over the folder around it", () => {
    expect(find(fuel, chats("fuel", exam, 1))).toEqual(exam);
  });
  it("matches a group by name, even an empty one", () => {
    expect(find(own)).toEqual(personal);
  });
  it("picks none when no group clearly holds the folder's chats", () => {
    expect(find(home)).toBeUndefined();
  });
});
