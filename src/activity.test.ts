import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { activityFolder, codexHookEvents, hookEvent, readActivity, recordActivity, whoRuns } from "./activity.js";
import { commitAll, hostRepo, knowledgeBase } from "./testing/host-repo.js";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const checkout = "/apps/pantry";
const session = "0c9e1d2a-0000-4000-8000-000000000001";

// A Claude Code hook's input, with the fields every hook has.
const input = (more: Record<string, unknown>) => ({ session_id: session, cwd: checkout, transcript_path: "/x.jsonl", ...more });

test("a prompt that starts a Revelio skill names the skill and its words, and any other prompt keeps no text", () => {
  expect(hookEvent(input({ hook_event_name: "UserPromptSubmit", prompt: "/map-the-app Write the Flow to write “Plan meals”." }), [checkout])).toEqual({
    session,
    event: "prompt",
    skill: "map-the-app",
    args: "Write the Flow to write “Plan meals”.",
  });
  expect(hookEvent(input({ hook_event_name: "UserPromptSubmit", prompt: "/revelio:write-a-flow" }), [checkout])).toEqual({
    session,
    event: "prompt",
    skill: "write-a-flow",
  });
  expect(hookEvent(input({ hook_event_name: "UserPromptSubmit", prompt: "my password is hunter2" }), [checkout])).toEqual({
    session,
    event: "prompt",
  });
  expect(hookEvent(input({ hook_event_name: "UserPromptSubmit", prompt: "/deploy now" }), [checkout])).toEqual({ session, event: "prompt" });
});

test("a slash command Claude Code expands names the skill when it is Revelio's", () => {
  expect(
    hookEvent(input({ hook_event_name: "UserPromptExpansion", command_name: "map-the-app", command_args: "" }), [checkout]),
  ).toEqual({ session, event: "prompt", skill: "map-the-app" });
  expect(hookEvent(input({ hook_event_name: "UserPromptExpansion", command_name: "deploy", command_args: "prod" }), [checkout])).toEqual({
    session,
    event: "prompt",
  });
});

test("a file read or written keeps only its path from the app's root, and never its content", () => {
  const read = input({ hook_event_name: "PostToolUse", tool_name: "Read", tool_input: { file_path: `${checkout}/web/src/page.tsx` } });
  const wrote = input({
    hook_event_name: "PostToolUse",
    tool_name: "Write",
    tool_input: { file_path: `${checkout}/knowledge-base/flows/plan-meals.yaml`, content: "name: Plan meals\n" },
  });
  const edited = input({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: `${checkout}/a.ts`, old_string: "x", new_string: "y" } });
  const outside = input({ hook_event_name: "PostToolUse", tool_name: "Read", tool_input: { file_path: "/etc/hosts" } });

  expect(hookEvent(read, [checkout])).toEqual({ session, event: "read", file: "web/src/page.tsx" });
  expect(hookEvent(wrote, [checkout])).toEqual({ session, event: "wrote", file: "knowledge-base/flows/plan-meals.yaml" });
  expect(hookEvent(edited, [checkout])).toEqual({ session, event: "wrote", file: "a.ts" });
  expect(hookEvent(outside, [checkout])).toEqual({ session, event: "read" });
});

test("a path is found from any of the app's roots, as a link and its target name the same folder", () => {
  const event = input({ hook_event_name: "PostToolUse", tool_name: "Read", tool_input: { file_path: "/private/apps/pantry/a.ts" } });

  expect(hookEvent(event, [checkout, "/private/apps/pantry"])).toEqual({ session, event: "read", file: "a.ts" });
});

test("a skill the agent starts is named when it is Revelio's, and any other is left out", () => {
  const skill = (name: string) => input({ hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: name } });

  expect(hookEvent(skill("write-a-flow"), [checkout])).toEqual({ session, event: "skill", skill: "write-a-flow" });
  expect(hookEvent(skill("revelio:map-the-app"), [checkout])).toEqual({ session, event: "skill", skill: "map-the-app" });
  expect(hookEvent(skill("deploy"), [checkout])).toBeUndefined();
});

test("waiting, stopping and ending are recorded, and any other hook or tool is not", () => {
  expect(hookEvent(input({ hook_event_name: "Notification", notification_type: "permission_prompt", message: "Allow?" }), [checkout])).toEqual({
    session,
    event: "waiting",
    for: "permission_prompt",
  });
  expect(hookEvent(input({ hook_event_name: "StopFailure" }), [checkout])).toEqual({ session, event: "stopped" });
  expect(hookEvent(input({ hook_event_name: "SessionEnd", reason: "exit" }), [checkout])).toEqual({ session, event: "ended" });
  expect(hookEvent(input({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "echo secret" } }), [checkout])).toBeUndefined();
  expect(hookEvent(input({ hook_event_name: "PreCompact" }), [checkout])).toBeUndefined();
  expect(hookEvent("not an object", [checkout])).toBeUndefined();
});

test("a command run by the agent is the agent's, in its session, and any other is the terminal's", () => {
  expect(whoRuns({ CLAUDE_CODE_CHILD_SESSION: "1", CLAUDE_CODE_SESSION_ID: session })).toEqual({ by: "agent", session });
  expect(whoRuns({ CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: session })).toEqual({ by: "terminal" });
  expect(whoRuns({})).toEqual({ by: "terminal" });
});

function app(): { root: string; home: string } {
  const root = hostRepo({ "README.md": "# Pantry\n" });
  commitAll(root, "the app");
  return { root, home: fs.mkdtempSync(path.join(os.tmpdir(), "revelio-home-")) };
}

test("events are kept one file per session, a terminal's in its own, and read back in the order they happened", () => {
  const { root, home } = app();
  const folder = activityFolder(root, home)!;

  recordActivity(root, home, { by: "agent", session, event: "read", file: "a.ts" }, new Date("2026-11-19T15:00:02Z"));
  recordActivity(root, home, { by: "terminal", event: "check", passed: true, problems: 0 }, new Date("2026-11-19T15:00:01Z"));

  expect(fs.readdirSync(folder).sort()).toEqual([`${session}.jsonl`, "terminal.jsonl"]);
  const real = fs.realpathSync(root);
  expect(readActivity(folder, real)).toEqual([
    { v: 1, at: "2026-11-19T15:00:01.000Z", checkout: real, by: "terminal", event: "check", passed: true, problems: 0 },
    { v: 1, at: "2026-11-19T15:00:02.000Z", checkout: real, session, by: "agent", event: "read", file: "a.ts" },
  ]);
  expect(readActivity(folder, "/another/checkout")).toEqual([]);
});

test("a line that cannot be read is skipped, and a session file older than a day is dropped", () => {
  const { root, home } = app();
  const folder = activityFolder(root, home)!;
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "old.jsonl"), "");
  const yesterday = new Date(Date.now() - 25 * 3600 * 1000);
  fs.utimesSync(path.join(folder, "old.jsonl"), yesterday, yesterday);
  fs.writeFileSync(path.join(folder, `${session}.jsonl`), "{ half a line\n");

  recordActivity(root, home, { by: "agent", session, event: "stopped" });

  expect(fs.existsSync(path.join(folder, "old.jsonl"))).toBe(false);
  expect(readActivity(folder, fs.realpathSync(root)).map((event) => event.event)).toEqual(["stopped"]);
});

test("recording never fails, even outside a git repo", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "not-a-repo-"));

  expect(() => recordActivity(folder, folder, { by: "terminal", event: "stopped" })).not.toThrow();
  expect(fs.readdirSync(folder)).toEqual([]);
});

// Runs the built binary as Claude Code runs an async hook: what happened on stdin.
function activity(root: string, home: string, stdin: string) {
  return spawnSync("node", [cli, "activity"], { cwd: root, input: stdin, encoding: "utf8", env: { ...process.env, HOME: home } });
}

test("revelio activity records what a hook says, prints nothing and exits 0, whatever it is given", () => {
  const { root, home } = app();
  const real = fs.realpathSync(root);
  const hook = { session_id: session, cwd: root, hook_event_name: "PostToolUse", tool_name: "Read", tool_input: { file_path: path.join(root, "README.md") } };

  const ran = activity(root, home, JSON.stringify(hook));
  const broken = activity(root, home, "{ not json");
  const outside = spawnSync("node", [cli, "activity"], { cwd: os.tmpdir(), input: JSON.stringify(hook), encoding: "utf8" });

  expect([ran.status, ran.stdout, ran.stderr]).toEqual([0, "", ""]);
  expect([broken.status, broken.stdout, broken.stderr]).toEqual([0, "", ""]);
  expect([outside.status, outside.stdout, outside.stderr]).toEqual([0, "", ""]);
  expect(readActivity(activityFolder(root, home)!, real)).toMatchObject([{ session, by: "agent", event: "read", file: "README.md" }]);
});

test("revelio check records its result, and who ran it", () => {
  const root = hostRepo({
    ...knowledgeBase("web/src/tool-step.tsx#ToolStep", "screen"),
    "web/src/tool-step.tsx": "export function ToolStep() {\n  return <div />;\n}\n",
  });
  commitAll(root, "the app");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "revelio-home-"));
  const env = { ...process.env, HOME: home, CLAUDE_CODE_CHILD_SESSION: "", CLAUDE_CODE_SESSION_ID: "", CODEX_THREAD_ID: "" };

  spawnSync("node", [cli, "check"], { cwd: root, encoding: "utf8", env });
  spawnSync("node", [cli, "check"], { cwd: root, encoding: "utf8", env: { ...env, CLAUDE_CODE_CHILD_SESSION: "1", CLAUDE_CODE_SESSION_ID: session } });

  expect(readActivity(activityFolder(root, home)!, fs.realpathSync(root))).toMatchObject([
    { by: "terminal", event: "check", passed: true, problems: 0 },
    { by: "agent", session, event: "check", passed: true, problems: 0 },
  ]);
});

test("revelio progress records the Area or the Flow a skill works on, and prints nothing", () => {
  const { root, home } = app();
  const env = { ...process.env, HOME: home, CLAUDE_CODE_CHILD_SESSION: "1", CLAUDE_CODE_SESSION_ID: session };

  const area = spawnSync("node", [cli, "progress", "--area", "Meal plan"], { cwd: root, encoding: "utf8", env });
  const flow = spawnSync("node", [cli, "progress", "--flow", "plan-meals"], { cwd: root, encoding: "utf8", env });
  const none = spawnSync("node", [cli, "progress"], { cwd: root, encoding: "utf8", env });

  expect([area.status, area.stdout, flow.status, flow.stdout]).toEqual([0, "", 0, ""]);
  expect(none.status).toBe(2);
  expect(none.stderr).toContain("revelio progress --area <name>");
  expect(readActivity(activityFolder(root, home)!, fs.realpathSync(root))).toMatchObject([
    { by: "agent", session, event: "progress", area: "Meal plan" },
    { by: "agent", session, event: "progress", flow: "plan-meals" },
  ]);
});

test("Codex skill mentions from the composer keep the skill and its arguments", () => {
  const [event] = codexHookEvents(input({
    hook_event_name: "UserPromptSubmit",
    prompt: "[$map-the-app](/my%20app/.agents/skills/map-the-app/SKILL.md) Write the Flow to write “Plan meals”.",
  }), [checkout]);
  expect(event).toEqual({ by: "agent", agent: "codex", session, event: "prompt", skill: "map-the-app", args: "Write the Flow to write “Plan meals”." });
});

test("Codex shell activity keeps only the path of a simple file read, and patch activity handles moves and multiple files", () => {
  const { root } = app();
  const tool = (name: string, command: string) => codexHookEvents(input({
    hook_event_name: "PostToolUse", cwd: root, tool_name: name, tool_input: { command },
  }), [root]);
  expect(tool("Bash", "cat README.md")).toMatchObject([{ event: "read", file: "README.md" }]);
  expect(tool("Bash", "echo secret")).toEqual([{ by: "agent", agent: "codex", session, event: "tool" }]);
  const edits = tool("apply_patch", "*** Begin Patch\n*** Update File: old.ts\n*** Move to: new.ts\n*** Delete File: ../outside.ts\n*** End Patch");
  expect(edits).toMatchObject([{ event: "wrote", file: "old.ts" }, { event: "wrote", file: "new.ts" }]);
});

test("the reviewed Codex hook records progress when the shell cannot write the personal activity folder", () => {
  const { root, home } = app();
  const cliEnv = { ...process.env, HOME: path.join(root, "README.md"), CODEX_THREAD_ID: session, CLAUDE_CODE_CHILD_SESSION: "" };
  const progress = spawnSync("node", [cli, "progress", "--area", "Meal plan"], { cwd: root, encoding: "utf8", env: cliEnv });
  expect(progress.status).toBe(0);
  const tool = { session_id: session, cwd: root, hook_event_name: "PostToolUse", tool_name: "Bash",
    tool_input: { command: 'npx revelio-ai progress --area "Meal plan"' }, tool_response: progress.stdout };
  const hook = spawnSync("node", [cli, "activity", "--codex"], {
    cwd: root, encoding: "utf8", input: JSON.stringify(tool), env: { ...process.env, HOME: home },
  });
  expect(hook.status).toBe(0);
  expect(readActivity(activityFolder(root, home)!, fs.realpathSync(root))).toMatchObject([
    { by: "agent", agent: "codex", session, event: "progress", area: "Meal plan" },
  ]);
});
