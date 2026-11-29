import { describe, expect, it } from "vitest";
import type { KnowledgeBase, RecentCommit } from "../../src/messages";
import { toChanges } from "./to-changes";

const now = Date.parse("2026-11-28T15:00:00Z");
const hoursAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString();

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

const commit = (sha: string, subject: string, date: string, flows: RecentCommit["flows"] = {}): RecentCommit => ({
  sha,
  subject,
  date,
  flows,
});

describe("toChanges", () => {
  it("names each Flow the work not committed changed, with its Area, its Actor, and why", () => {
    const changes = toChanges(kb, [], { "add-an-item": [{ file: "src/list/AddItemBox.tsx", parts: ["box", "gone"] }] }, now);

    expect(changes.uncommitted).toEqual([
      {
        id: "add-an-item",
        name: "Add an item to the list",
        about: "Grocery list · done by a Cook",
        because: [{ file: "src/list/AddItemBox.tsx", parts: ["Add item box", "gone"] }],
      },
    ]);
  });

  it("says “an” before an Actor whose name starts with a vowel", () => {
    const changes = toChanges(kb, [], { invite: [{ file: "src/invite.ts", parts: [] }] }, now);
    expect(changes.uncommitted[0]?.about).toBe("Household · done by an Admin");
  });

  it("lists the Flows in the order of the app, and leaves out those the knowledge base no longer has", () => {
    const changes = toChanges(
      kb,
      [commit("c1".repeat(20), "Sync", hoursAgo(5), { invite: ["a.ts"], gone: ["b.ts"], "add-an-item": ["c.ts"] })],
      { invite: [], "add-an-item": [], gone: [] },
      now,
    );

    expect(changes.uncommitted.map((flow) => flow.id)).toEqual(["add-an-item", "invite"]);
    const [group] = changes.groups;
    expect(group?.kind === "commit" && group.flows.map((flow) => flow.id)).toEqual(["add-an-item", "invite"]);
  });

  it("shows each commit that changed a Flow with its Flows, and the files that changed them", () => {
    const sha = "7c2e9a4".padEnd(40, "0");
    const changes = toChanges(
      kb,
      [commit(sha, "feat!: sync the list over websockets", hoursAgo(5), { "add-an-item": ["src/a.ts"], "check-off": ["src/a.ts", "src/b.ts"] })],
      {},
      now,
    );

    expect(changes.groups).toEqual([
      {
        kind: "commit",
        sha,
        short: "7c2e9a4",
        subject: "feat!: sync the list over websockets",
        ago: "5 hours ago",
        files: ["src/a.ts", "src/b.ts"],
        flows: [
          { id: "add-an-item", name: "Add an item to the list", about: "Grocery list · done by a Cook" },
          { id: "check-off", name: "Check off items in the store", about: "Grocery list · done by a Cook" },
        ],
      },
    ]);
  });

  it("folds each run of commits that changed no Flow into one, with the days they were made", () => {
    const changes = toChanges(
      kb,
      [
        commit("a".repeat(40), "chore: release 1.4.0", hoursAgo(1)),
        commit("b".repeat(40), "chore: update dependencies", hoursAgo(2)),
        commit("c".repeat(40), "feat: sync", hoursAgo(3), { "add-an-item": ["src/a.ts"] }),
        commit("d".repeat(40), "docs: explain", "2026-11-18T10:00:00Z"),
        commit("e".repeat(40), "test: add tests", "2026-11-10T10:00:00Z"),
        commit("f".repeat(40), "chore: one more", "2026-11-10T09:00:00Z", { gone: ["x.ts"] }),
      ],
      {},
      now,
    );

    expect(changes.groups.map((group) => group.kind)).toEqual(["quiet", "commit", "quiet"]);
    expect(changes.groups[0]).toEqual({
      kind: "quiet",
      when: "Today",
      commits: [
        { sha: "a".repeat(40), short: "aaaaaaa", subject: "chore: release 1.4.0" },
        { sha: "b".repeat(40), short: "bbbbbbb", subject: "chore: update dependencies" },
      ],
    });
    expect(changes.groups[2]).toMatchObject({ kind: "quiet", when: "Nov 10 – Nov 18" });
    expect(changes.groups[2]?.kind === "quiet" && changes.groups[2].commits).toHaveLength(3);
  });

  it("names the year of a day in another year", () => {
    const changes = toChanges(kb, [commit("a".repeat(40), "Old", "2025-03-04T10:00:00Z")], {}, now);
    expect(changes.groups[0]).toMatchObject({ when: "Mar 4, 2025" });
  });

  it("counts the commits it read", () => {
    const changes = toChanges(kb, [commit("a".repeat(40), "One", hoursAgo(1)), commit("b".repeat(40), "Two", hoursAgo(2))], {}, now);
    expect(changes.commits).toBe(2);
  });
});
