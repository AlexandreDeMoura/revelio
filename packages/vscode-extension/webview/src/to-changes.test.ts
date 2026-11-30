import { describe, expect, it } from "vitest";
import type { KnowledgeBase, RecentCommit } from "../../src/messages";
import { toChanges } from "./to-changes";

const now = Date.parse("2026-11-28T15:00:00Z");
const anHourAgo = new Date(now - 3_600_000).toISOString();

const qa = { setup: [], steps: [] };
const flow = (name: string, area: string, actor = "cook") => ({
  name,
  area,
  actor,
  goal: `The goal of ${name}.`,
  trigger: "Something happens.",
  paths: [{ id: "main", name: "Main path", outcome: "Done.", qa, steps: [] }],
});

const kb: KnowledgeBase = {
  repo: { name: "pantry", root: "/apps/pantry" },
  actors: { cook: { name: "Cook", is: "Does the shopping." }, admin: { name: "Admin", is: "Runs the app." } },
  areas: { list: { name: "Grocery list", is: "The list." }, team: { name: "Household", is: "Who shares it." } },
  flows: {
    "add-an-item": flow("Add an item to the list", "list"),
    "check-off": flow("Check off items in the store", "list"),
    "invite": flow("Invite to the household", "team", "admin"),
  },
  parts: {
    box: { name: "Add item box", is: "Reads what the Cook types.", anchors: [] },
    sync: { name: "List sync", is: "Keeps the list the same everywhere.", anchors: [] },
  },
};

describe("toChanges", () => {
  it("shows each committed file even if its Flow is absent from the current Knowledge base", () => {
    const files = ["knowledge-base/flows/invite.yaml", "knowledge-base/flows/gone.yaml"];
    const commit: RecentCommit = { sha: "a".repeat(40), subject: "Update Flows", date: anHourAgo, files };
    expect(toChanges(kb, [commit], now)).toEqual([{
      sha: commit.sha, short: "aaaaaaa", subject: commit.subject, ago: "1 hour ago", files,
      flows: [
        { id: "invite", name: "Invite to the household", about: "Household · done by an Admin", available: true },
        { id: "gone", name: "gone.yaml", about: "Flow unavailable in this checkout", available: false },
      ],
    }]);
  });
});
