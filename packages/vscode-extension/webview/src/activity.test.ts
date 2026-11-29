import { describe, expect, it } from "vitest";
import type { ActivityWhat } from "../../../../src/activity-event.js";
import type { AgentWork } from "../../../../src/view/agent-work.js";
import type { ActivityEvent, KnowledgeBase } from "../../src/messages";
import { activityHappenings, activityWords, eventText, liveWork, merged, withSources } from "./activity";
import type { Happening } from "./happening-now";
import { toOverview } from "./to-overview";

const qa = { setup: [], steps: [] };
const kb: KnowledgeBase = {
  repo: { name: "pantry", root: "/apps/pantry" },
  actors: { cook: { name: "Cook", is: "Cooks." } },
  areas: {
    list: { name: "Grocery list", is: "The list." },
    meals: { name: "Meal plan", is: "The week.", flows_to_write: { "plan-meals": { name: "Plan meals", is: "Plans the week." } } },
  },
  flows: {
    "add-an-item": {
      name: "Add an item",
      area: "list",
      actor: "cook",
      goal: "Add.",
      trigger: "Types.",
      paths: [{ id: "main", name: "Main path", outcome: "Added.", qa, steps: [{ id: "one", system: "Saves.", parts: ["box"] }] }],
    },
  },
  parts: { box: { name: "Box", is: "The box.", anchors: [{ label: "Box", at: "web/src/Box.tsx#Box", side: "screen" }] } },
};
const mapping = { areas: [{ name: "Meal plan", state: "in progress" }], files: { "web/src/meals/page.tsx": "Meal plan" } };
const words = activityWords(kb, mapping);

const start = Date.parse("2026-11-19T15:00:00Z");
const event = (seconds: number, what: ActivityWhat & Partial<Pick<ActivityEvent, "by" | "session">>): ActivityEvent =>
  ({ v: 1, at: new Date(start + seconds * 1000).toISOString(), checkout: "/apps/pantry", session: "s1", by: "agent", ...what }) as ActivityEvent;

describe("eventText", () => {
  it("names the Area of a file read, from the Mapping record or from the Parts' Anchors", () => {
    expect(eventText(event(0, { event: "read", file: "web/src/meals/page.tsx" }), words)).toBe("Reading the code behind Meal plan");
    expect(eventText(event(0, { event: "read", file: "web/src/Box.tsx" }), words)).toBe("Reading the code behind Grocery list");
    expect(eventText(event(0, { event: "read", file: "README.md" }), words)).toBe("Reading README.md");
  });

  it("names a Flow by its name, and says what started and what the check said", () => {
    expect(eventText(event(0, { event: "prompt", skill: "map-the-app" }), words)).toBe("The agent started mapping with /map-the-app");
    expect(eventText(event(0, { event: "progress", flow: "plan-meals" }), words)).toBe("Writing the Flow “Plan meals”");
    expect(eventText(event(0, { event: "wrote", file: "knowledge-base/flows/add-an-item.yaml" }), words)).toBe("Writing the Flow “Add an item”");
    expect(eventText(event(0, { by: "terminal", event: "check", passed: true, problems: 0 }), words)).toBe(
      "npx revelio-ai check: Knowledge base check passed.",
    );
    expect(eventText(event(0, { by: "stop-hook", event: "check", passed: false, problems: 2 }), words)).toBe(
      "When the agent stopped: Knowledge base check failed: 2 problems.",
    );
  });
});

describe("activityHappenings", () => {
  it("lists what happened since the view opened, the newest first, with who did it", () => {
    const events = [
      event(-5, { event: "prompt", skill: "write-a-flow" }),
      event(1, { event: "prompt", skill: "map-the-app" }),
      event(2, { by: "terminal", session: undefined, event: "check", passed: true, problems: 0 }),
    ];
    expect(activityHappenings(events, start, words)).toEqual([
      { text: "npx revelio-ai check: Knowledge base check passed.", source: "terminal", at: start + 2000, toast: true },
      { text: "The agent started mapping with /map-the-app", source: "agent", at: start + 1000, toast: false },
    ]);
  });

  it("lists a skill typed in the chat once, though Claude Code tells of it twice", () => {
    const events = [event(1, { event: "prompt", skill: "map-the-app" }), event(1.2, { event: "prompt", skill: "map-the-app" })];
    expect(activityHappenings(events, start, words).map((happening) => happening.text)).toEqual(["The agent started mapping with /map-the-app"]);
  });

  it("lists the files the agent reads one after the other as one, the last, and leaves out what it writes and plain prompts", () => {
    const events = [
      event(1, { event: "prompt" }),
      event(2, { event: "read", file: "web/src/Box.tsx" }),
      event(3, { event: "read", file: "web/src/meals/page.tsx" }),
      event(4, { event: "wrote", file: "knowledge-base/flows/plan-meals.yaml" }),
      event(5, { event: "progress", flow: "plan-meals" }),
      event(6, { event: "read", file: "README.md" }),
      event(7, { event: "waiting", for: "idle_prompt" }),
    ];
    expect(activityHappenings(events, start, words).map((happening) => happening.text)).toEqual([
      "Reading README.md",
      "Writing the Flow “Plan meals”",
      "Reading the code behind Meal plan",
    ]);
  });
});

describe("withSources", () => {
  it("gives the agent as the source of a change in the knowledge base whose file it wrote just before", () => {
    const saved: Happening = { text: "Saved", source: "file", at: start + 2000, file: "knowledge-base/flows/plan-meals.yaml" };
    const wrote = event(1, { event: "wrote", file: "knowledge-base/flows/plan-meals.yaml" });
    expect(withSources([saved], [wrote])[0]?.source).toBe("agent");
    expect(withSources([saved], [{ ...wrote, at: new Date(start - 120_000).toISOString() }])[0]?.source).toBe("file");
    expect(merged([saved], [{ ...saved, at: start + 5000, text: "Later" }]).map((happening) => happening.text)).toEqual(["Later", "Saved"]);
  });
});

describe("liveWork", () => {
  const overview = toOverview(kb);
  const work = (more: Partial<AgentWork>): AgentWork => ({
    session: "s1",
    waiting: false,
    mapping: true,
    skill: "map-the-app",
    latest: event(1, { event: "read", file: "web/src/Box.tsx" }),
    ...more,
  });

  it("marks the Area the skill reported, else the one the Mapping record has in progress, else the Area of the last file read", () => {
    expect(liveWork(work({ area: "grocery list" }), overview, words, mapping)?.area).toBe("list");
    expect(liveWork(work({}), overview, words, mapping)?.area).toBe("meals");
    expect(liveWork(work({ lastRead: "web/src/Box.tsx" }), overview, words, null)?.area).toBe("list");
    expect(liveWork(work({}), overview, words, null)?.area).toBeUndefined();
  });

  it("marks the Flow to write being written, by its id or by the name the prompt gave", () => {
    expect(liveWork(work({ writing: { id: "plan-meals" } }), overview, words, null)?.writing).toBe("plan-meals");
    expect(liveWork(work({ writing: { name: "Plan meals" } }), overview, words, null)?.writing).toBe("plan-meals");
    expect(liveWork(work({ writing: { id: "add-an-item" } }), overview, words, null)?.writing).toBeUndefined();
  });

  it("says what the agent does now, or that it waits, and nothing when it does not map", () => {
    expect(liveWork(work({}), overview, words, null)?.text).toBe("Reading the code behind Grocery list.");
    expect(liveWork(work({ waiting: true }), overview, words, null)?.text).toBe("The agent is waiting for you in the chat.");
    expect(liveWork(work({ mapping: false }), overview, words, null)).toBeUndefined();
    expect(liveWork(undefined, overview, words, null)).toBeUndefined();
  });
});
