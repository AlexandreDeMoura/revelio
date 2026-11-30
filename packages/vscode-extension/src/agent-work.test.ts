import { describe, expect, it } from "vitest";
import { agentWork, STALE_MS, wantsPoll } from "../../../src/view/agent-work.js";
import type { ActivityWhat } from "../../../src/activity-event.js";
import type { ActivityEvent } from "./messages";

const start = Date.parse("2026-11-19T15:00:00Z");
const at = (seconds: number) => new Date(start + seconds * 1000).toISOString();
type What = ActivityWhat & Partial<Pick<ActivityEvent, "by" | "session">>;
const event = (seconds: number, what: What): ActivityEvent =>
  ({ v: 1, at: at(seconds), checkout: "/apps/pantry", session: "s1", by: "agent", ...what }) as ActivityEvent;

const mapping = [
  event(0, { event: "prompt", skill: "map-the-app" }),
  event(5, { event: "progress", area: "Meal plan" }),
  event(9, { event: "read", file: "web/src/meal-plan.tsx" }),
];
const soon = start + 10_000;

describe("agentWork", () => {
  it("follows a session that started mapping, with the Area it reported and the last file it read", () => {
    expect(agentWork(mapping, null, soon)).toEqual({
      session: "s1",
      waiting: false,
      skill: "map-the-app",
      mapping: true,
      latest: mapping[2],
      area: "Meal plan",
      lastRead: "web/src/meal-plan.tsx",
    });
  });

  it("knows the Flow being written from the skill's report, or from the prompt that names it", () => {
    const named = [event(0, { event: "prompt", skill: "map-the-app", args: "Write the Flow to write “Plan meals”." })];
    expect(agentWork(named, null, soon)?.writing).toEqual({ name: "Plan meals" });
    const reported = [...named, event(3, { event: "skill", skill: "write-a-flow" }), event(4, { event: "progress", flow: "plan-meals" })];
    expect(agentWork(reported, null, soon)).toMatchObject({ skill: "write-a-flow", mapping: true, writing: { id: "plan-meals" } });
  });

  it("is not mapping while the last Revelio skill the session started is not one that maps", () => {
    const work = [...mapping, event(20, { event: "prompt", skill: "maintain-knowledge-base" })];
    expect(agentWork(work, null, soon + 20_000)).toMatchObject({ mapping: false, skill: "maintain-knowledge-base" });
    expect(agentWork([event(0, { event: "prompt" })], null, soon)).toMatchObject({ mapping: false });
  });

  it("ends when the agent stops or its session ends, and starts again with the next prompt", () => {
    const stopped = [...mapping, event(12, { by: "stop-hook", event: "stopped" })];
    expect(agentWork(stopped, null, soon + 5000)).toBeUndefined();
    expect(agentWork([...mapping, event(12, { event: "ended" })], null, soon + 5000)).toBeUndefined();
    expect(agentWork([...stopped, event(30, { event: "prompt" })], null, soon + 30_000)).toMatchObject({ mapping: true });
  });

  it("waits for the Builder on a permission, and not once Claude Code says it is only idle", () => {
    expect(agentWork([...mapping, event(12, { event: "waiting", for: "permission_prompt" })], null, soon)).toMatchObject({ waiting: true });
    expect(agentWork([...mapping, event(12, { event: "waiting", for: "idle_prompt" })], null, soon)).toBeUndefined();
  });

  it("follows what Claude Code says of the session, which knows of an Esc or a closed window", () => {
    expect(agentWork(mapping, { s1: "busy" }, soon)).toMatchObject({ waiting: false });
    expect(agentWork(mapping, { s1: "waiting" }, soon)).toMatchObject({ waiting: true });
    expect(agentWork(mapping, { s1: "idle" }, soon)).toBeUndefined();
    expect(agentWork(mapping, {}, soon)).toBeUndefined();
  });

  it("takes a session with no event for a long time as no longer working", () => {
    expect(agentWork(mapping, null, start + 9000 + STALE_MS + 1)).toBeUndefined();
    expect(agentWork(mapping, { s1: "busy" }, start + 9000 + STALE_MS + 1)).toBeUndefined();
  });

  it("follows the session with the newest event, and leaves out the terminal's", () => {
    const other = [event(11, { session: "s2", event: "prompt", skill: "write-a-flow" })];
    const terminal = [event(12, { by: "terminal", session: undefined, event: "check", passed: true, problems: 0 })];
    expect(agentWork([...mapping, ...other, ...terminal], null, soon)).toMatchObject({ session: "s2", skill: "write-a-flow" });
  });
});

describe("wantsPoll", () => {
  it("asks Claude Code while the events say a session may still work", () => {
    expect(wantsPoll(mapping, soon)).toBe(true);
    expect(wantsPoll([...mapping, event(12, { event: "stopped" })], soon)).toBe(false);
    expect(wantsPoll([], soon)).toBe(false);
  });
});

it("keeps Codex mapping visible during a Claude session poll and stops it on interrupt", () => {
  const codex = mapping.map(e => ({ ...e, agent: "codex" as const }));
  expect(agentWork(codex, {}, soon)).toMatchObject({ mapping: true });
  expect(wantsPoll(codex, soon)).toBe(false);
  expect(agentWork([...codex, { ...event(10, { event: "stopped" }), agent: "codex" }], {}, soon)).toBeUndefined();
});

it("keeps a stopped Codex mapping turn inactive when a check result arrives afterward", () => {
  const check = { ...event(13, { event: "check", passed: true, problems: 0 }), agent: "codex" as const };
  const codex = mapping.map(e => ({ ...e, agent: "codex" as const }));
  const stopped = { ...event(12, { by: "stop-hook", event: "stopped" }), agent: "codex" as const };
  const later = start + 15_000;

  expect(agentWork([...codex, check], {}, later)).toMatchObject({ mapping: true, latest: check });
  expect(agentWork([...codex, stopped, check], {}, later)).toBeUndefined();

  const next = { ...event(14, { event: "prompt", skill: "map-the-app" }), agent: "codex" as const };
  expect(agentWork([...codex, stopped, check, next], {}, later)).toMatchObject({ mapping: true, latest: next });
});
