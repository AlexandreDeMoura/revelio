#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { parseArgs } from "node:util";
import { codexHookEvents, hookEvent, recordActivity, recordCommandActivity } from "./activity.js";
import { runDeterministicCheck } from "./deterministic-check.js";
import { offerToMap } from "./first-run.js";
import { init, uninstall } from "./init.js";
import { qaResultsFile } from "./qa-results.js";
import { problemLines, stopHook } from "./stop-hook.js";
import { startView } from "./view.js";

// The knowledge base sits at the root of the git repo, wherever in it the
// command is run from. `quiet` keeps git's own error off the screen.
function repoRoot({ quiet = false } = {}): string {
  return execFileSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
    ...(quiet && { stdio: ["ignore", "pipe", "ignore"] as const }),
  }).trim();
}

// A map can be read and checked before the folder has a git history.
function appFolder(): string {
  try { return repoRoot({ quiet: true }); }
  catch { return process.cwd(); }
}

async function check(): Promise<number> {
  const root = appFolder();
  const problems = await runDeterministicCheck(root);
  // The Overview in VS Code shows every run of the check: the agent's and the terminal's.
  recordCommandActivity(root, os.homedir(), process.env, { event: "check", passed: problems.length === 0, problems: problems.length });
  if (problems.length === 0) {
    console.log("Knowledge base check passed.");
    return 0;
  }
  console.log(`Knowledge base check failed: ${problems.length === 1 ? "1 problem" : `${problems.length} problems`}.\n`);
  console.log(problemLines(problems));
  return 1;
}

// Keeps serving until the process is stopped.
async function view(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { port: { type: "string", default: "4173" } } });
  const { url } = await startView(appFolder(), { port: Number(values.port) });
  console.log(`Knowledge base web view: ${url}`);
}

// Asks in the terminal, when init has one on both sides.
async function ask(question: string): Promise<string> {
  const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await terminal.question(question);
  } catch {
    return "n";
  } finally {
    terminal.close();
  }
}

function onPath(command: string): boolean {
  const names = process.platform === "win32" ? [`${command}.cmd`, `${command}.exe`] : [command];
  return (process.env.PATH ?? "")
    .split(path.delimiter)
    .some((folder) => folder && names.some((name) => fs.existsSync(path.join(folder, name))));
}

// `--shared` is how Revelio up to 0.3.0 asked for what `init` now always does.
async function install(args: string[]): Promise<number> {
  parseArgs({ args, options: { shared: { type: "boolean", default: false } } });
  try {
    const root = repoRoot();
    const installed = init(root, process.cwd(), os.homedir());
    console.log("Revelio is installed in this app: commit what it added, and knowledge-base/ with the code once it is written.");
    console.log(`  ${installed.wrote.join("  ")}`);
    console.log("In Codex, trust this project and review Revelio’s hooks with /hooks.");
    if (installed.fromFledgy) {
      console.log("Fledgy is now Revelio: your Fledgy install is replaced, so type npx revelio-ai where you typed git fledgy.");
    }
    if (installed.privateRemoved) {
      console.log("Your private install is gone, and git now sees knowledge-base/: commit it with the rest.");
    }
    if (installed.fledgyPackageIn !== undefined) console.log(fledgyStillIn(installed.fledgyPackageIn));
    const view = `npx revelio-ai view${installed.installedIn ? ` in ${installed.installedIn.split(path.sep).join("/")}/` : ""}`;
    await offerToMap({
      where: fs.realpathSync(process.cwd()) === fs.realpathSync(root) ? "here" : "at the repo root",
      view,
      ask: process.stdin.isTTY && process.stdout.isTTY ? ask : undefined,
      claudeOnPath: onPath("claude"),
      codexOnPath: onPath("codex"),
      openCodex: () => {
        spawnSync("codex", ["$map-the-app"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
      },
      mapped: fs.existsSync(path.join(root, "knowledge-base")),
      print: (text) => console.log(text),
      openClaude: () => {
        spawnSync("claude", ["/map-the-app"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
      },
    });
    return 0;
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
}

function remove(): number {
  try {
    const root = repoRoot();
    const { removed, knowledgeBase, packageIn, fledgyPackageIn, commandKeptFor } = uninstall(root, process.cwd(), os.homedir());
    console.log(removed.length === 0 ? "Revelio was not installed here. Nothing to do." : "Revelio is removed.");
    if (removed.length > 0) console.log(`  ${removed.join("  ")}`);
    if (commandKeptFor) console.log(`git revelio is kept: the private install in ${commandKeptFor} uses it.`);
    if (knowledgeBase) {
      const hidden = removed.includes(".revelio/") ? ", still hidden from git" : "";
      console.log(`knowledge-base/ is kept${hidden}. To delete it: rm -rf knowledge-base`);
    }
    const results = qaResultsFile(root, os.homedir());
    if (results && fs.existsSync(results)) {
      console.log(`Your QA Results are kept in ${path.dirname(results)}. To delete them: rm -rf "${path.dirname(results)}"`);
    }
    if (packageIn !== undefined) {
      console.log(`Revelio is still in the app's package.json: run \`npm uninstall revelio-ai\`${packageIn ? ` in ${packageIn}/` : ""}.`);
    }
    if (fledgyPackageIn !== undefined) console.log(fledgyStillIn(fledgyPackageIn));
    return 0;
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
}

// `folder` is where the app depends on Fledgy, from the git root, "" for the root itself.
function fledgyStillIn(folder: string): string {
  return `Fledgy, Revelio's former name, is still in the app's package.json: run \`npm uninstall fledgy\`${folder ? ` in ${folder}/` : ""}.`;
}

// Both hosts say on stdin whether a hook already sent the agent
// back, and reads the answer from stdout.
async function answerStop(codex: boolean): Promise<void> {
  const { stop_hook_active, session_id } = JSON.parse(fs.readFileSync(0, "utf8")) as { stop_hook_active?: boolean; session_id?: string };
  const answer = await stopHook(repoRoot(), stop_hook_active === true, os.homedir(), session_id, codex ? "codex" : undefined);
  if (answer || codex) console.log(JSON.stringify(answer ?? {}));
}

// Record the host's lifecycle event for the Overview. Activity errors stay out of the agent's turn.
function activity(codex: boolean): void {
  try {
    const root = repoRoot({ quiet: true });
    const raw: unknown = JSON.parse(fs.readFileSync(0, "utf8"));
    const roots = [root, fs.realpathSync(root)];
    if (codex) {
      for (const event of codexHookEvents(raw, roots)) recordActivity(root, os.homedir(), event);
    } else {
      const what = hookEvent(raw, roots);
      if (what) recordActivity(root, os.homedir(), { by: "agent", ...what });
    }
  } catch {
    // Not in a git repo, or nothing readable on stdin: nothing to record.
  }
}

// Run by the skills, to say which Area or Flow they work on. It prints nothing, so it costs the
// agent nothing to read.
function progress(args: string[]): number {
  let values: { area?: string; flow?: string };
  try {
    ({ values } = parseArgs({ args, options: { area: { type: "string" }, flow: { type: "string" } } }));
  } catch {
    values = {};
  }
  if (!values.area && !values.flow) {
    console.error("Usage: revelio progress --area <name>\n       revelio progress --flow <id>");
    return 2;
  }
  try {
    recordCommandActivity(repoRoot({ quiet: true }), os.homedir(), process.env, {
      event: "progress",
      ...(values.area && { area: values.area }),
      ...(values.flow && { flow: values.flow }),
    });
  } catch {
    // Not in a git repo: nothing to record.
  }
  return 0;
}

const [command, ...args] = process.argv.slice(2);
if (command === "check") {
  process.exitCode = await check();
} else if (command === "view") {
  await view(args);
} else if (command === "init") {
  process.exitCode = await install(args);
} else if (command === "uninstall") {
  process.exitCode = remove();
} else if (command === "stop-hook") {
  await answerStop(args.includes("--codex"));
} else if (command === "activity") {
  activity(args.includes("--codex"));
} else if (command === "progress") {
  process.exitCode = progress(args);
} else {
  console.error(
    "Usage: revelio init\n       revelio uninstall\n       revelio check\n       revelio view [--port <number>]\n       revelio progress --area <name> | --flow <id>",
  );
  process.exitCode = 2;
}
