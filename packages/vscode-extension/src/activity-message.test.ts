import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { recordActivity } from "../../../src/activity.js";
import { activityMessage, mappingRecord } from "../../../src/view/activity-message.js";
import { agentSessions, claudeCandidates } from "../../../src/view/agent-sessions.js";

const record = `# Mapping record

Inventory taken at commit \`4f1c2ab9\`: 22 pages.
Pilot: passed

## Areas

| Area | Is | Flows, roughly | Such as | State |
|---|---|---|---|---|
| Chat | Talking to an agent in a thread. | 8 | Start a thread | in progress |
| Meal plan | Planning the week. | 3 | Plan meals | not gone into |

## Entry points

An Entry point is a page, an endpoint, a scheduled job or an incoming event.

| Kind | Entry point | In | Area | Belongs to |
|---|---|---|---|---|
| page | /agents/[id]/chat | web/src/app/agents/[id]/chat/page.tsx | Chat | Flow: start-a-thread |
| endpoint | POST /threads/{id}/runs | \`backend/app/runs/router.py\` | Chat | Flow to write: stop-a-run |
| endpoint | GET /health | backend/app/main.py | | no Flow: the host's uptime probe |
`;

describe("mappingRecord", () => {
  it("reads each Area with its State, and the Area of each file that declares an Entry point", () => {
    expect(mappingRecord(record)).toEqual({
      areas: [
        { name: "Chat", state: "in progress" },
        { name: "Meal plan", state: "not gone into" },
      ],
      files: {
        "web/src/app/agents/[id]/chat/page.tsx": "Chat",
        "backend/app/runs/router.py": "Chat",
      },
    });
  });

  it("reads nothing from a file with no tables", () => {
    expect(mappingRecord("# Mapping record\n")).toEqual({ areas: [], files: {} });
  });
});

function app(files: Record<string, string> = {}): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pantry-"));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=B", "-c", "user.email=b@x", ...args], { cwd: root });
  git("init", "--quiet");
  git("commit", "--quiet", "--allow-empty", "-m", "the app");
  return root;
}

describe("activityMessage", () => {
  it("sends the events of this checkout, the sessions Claude Code gave, and the Mapping record", () => {
    const root = app({ "knowledge-base/mapping-record.md": record });
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "home-"));
    recordActivity(root, home, { by: "agent", session: "s1", event: "read", file: "a.ts" });

    const message = activityMessage(root, home, { s1: "busy" });

    expect(message.type).toBe("activity");
    expect(message.events).toMatchObject([{ session: "s1", event: "read", file: "a.ts", checkout: fs.realpathSync(root) }]);
    expect(message.sessions).toEqual({ s1: "busy" });
    expect(message.mapping?.areas[0]).toEqual({ name: "Chat", state: "in progress" });
  });

  it("sends no event and no Mapping record where there are none, or no app", () => {
    const root = app();
    expect(activityMessage(root, fs.mkdtempSync(path.join(os.tmpdir(), "home-")), null)).toEqual({
      type: "activity",
      events: [],
      sessions: null,
      mapping: null,
    });
    expect(activityMessage(undefined, os.tmpdir(), null)).toEqual({ type: "activity", events: [], sessions: null, mapping: null });
  });
});

describe("agentSessions", () => {
  it("keeps each session's id and status from claude agents --json", () => {
    const json = JSON.stringify([
      { pid: 1, cwd: "/apps/pantry", kind: "interactive", sessionId: "s1", status: "busy" },
      { cwd: "/apps/pantry", sessionId: "s2", status: "waiting", waitingFor: "permission" },
      { cwd: "/apps/pantry", sessionId: "s3" },
      { cwd: "/apps/pantry", sessionId: "s4", status: "thinking hard" },
    ]);
    expect(agentSessions(json)).toEqual({ s1: "busy", s2: "waiting", s3: "idle", s4: "busy" });
  });

  it("gives nothing for what it cannot read", () => {
    expect(agentSessions("not json")).toBeUndefined();
    expect(agentSessions('{"sessions": []}')).toBeUndefined();
  });

  it("looks for claude on the PATH, then where its installers put it, then in the Claude Code extension", () => {
    expect(claudeCandidates({ PATH: ["/usr/bin", "/opt/bin"].join(path.delimiter) }, "/Users/me", "/ext/claude-code")).toEqual([
      path.join("/usr/bin", "claude"),
      path.join("/opt/bin", "claude"),
      path.join("/Users/me", ".local", "bin", "claude"),
      path.join("/Users/me", ".claude", "local", "claude"),
      "/opt/homebrew/bin/claude",
      "/usr/local/bin/claude",
      path.join("/ext/claude-code", "resources", "native-binary", "claude"),
    ]);
  });
});
