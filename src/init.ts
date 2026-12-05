import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { appDataDirectory } from "./qa-results.js";

// The npm package, as npm and `npx` name it.
const packageName = "revelio-ai";
// The command the package puts on the path, which also names everything init
// writes: the Stop hook's binary, the markers.
const command = "revelio";
// The skills are plain files kept beside `src` and `dist`, where a Claude Code
// plugin has them.
const skills = new URL("../skills/", import.meta.url);
// Ends the instruction line, and finds it again on the next run.
const marker = `<!-- ${command} -->`;

// Up to 0.3.0, `init` made a private install, for one Builder only: the
// library in `.revelio/` at the git root, its Stop hook in the local settings,
// its line in `CLAUDE.local.md`, and all of it hidden from git by the local
// exclude, the knowledge base too. A `git revelio` alias in the repo's local
// config ran that copy. Init and uninstall take such an install over, so
// nothing else reads these.
const privateFolder = ".revelio";
const aliasKey = `alias.${command}`;
// Revelio's note, in the same config, of the alias it wrote. The alias is
// Revelio's only while the two match, so one the Builder had, or changed
// since, is never removed.
const ownedKey = `${command}.alias`;

// What Fledgy, Revelio's former name, wrote. Init and uninstall take a Fledgy
// install over, so nothing else reads these.
const fledgy = {
  folder: ".fledgy",
  marker: "<!-- fledgy -->",
  hookEnd: 'fledgy" stop-hook',
  aliasKey: "alias.fledgy",
  ownedKey: "fledgy.alias",
  blockStart: "# fledgy: hidden from git for a private install",
  blockEnd: "# end fledgy",
};

// `installedIn` is the folder with the package, from the git root.
// `privateRemoved` says a private install was taken over, and `fromFledgy`
// that a private Fledgy install was. `fledgyPackageIn` is where the app still
// depends on Fledgy, from the git root.
export type Installed = {
  wrote: string[];
  installedIn: string;
  privateRemoved: boolean;
  fromFledgy: boolean;
  fledgyPackageIn: string | undefined;
};

// Installs both agents’ skills, instructions and hooks in the app, at
// the git root, for the team to commit with the knowledge base. `from` is the
// folder the command was run in, and `home` the Builder's home folder. It
// takes a private install over, and stops hiding `knowledge-base/` so that it
// can be committed. Safe to run again: it refreshes what it wrote before,
// which is how an upgrade happens, from Fledgy too.
export function init(repoRoot: string, from: string, home: string): Installed {
  const installedIn = path.relative(repoRoot, folderWithThePackage(repoRoot, from));
  const settings = readSettings(repoRoot, ".claude/settings.json");
  const codex = readSettings(repoRoot, ".codex/hooks.json");
  const links = codexSkillLinks(repoRoot);
  for (const link of links) {
    if (link.exists && !link.ours) throw new Error(`A Codex skill already exists at ${link.file}. Nothing was written.`);
  }
  const codexHooks = withCodexHooks(codex.content, installedIn);
  // The local exclude is shared by every checkout of the repo: it cannot stop
  // hiding the knowledge base here and keep hiding another private install.
  const [other] = [...otherPrivateInstalls(repoRoot), ...otherCheckoutsWith(repoRoot, fledgy.folder)];
  if (other) {
    throw new Error(
      `Another checkout of this repo has a private install, in ${other}. ` +
        "The two share what git hides, so installing here would show its files to git. Nothing was written. " +
        `To go on, first run npx ${packageName} uninstall in that checkout.`,
    );
  }
  const left = leaveFledgy(repoRoot, home);
  const privateRemoved = removePrivate(repoRoot, { keepHidden: false }).had;
  copySkills(repoRoot);
  fs.mkdirSync(path.join(repoRoot, ".agents/skills"), { recursive: true });
  for (const link of links) {
    if (!link.exists) fs.symlinkSync(link.target, link.file, "dir");
  }
  writeSettings(codex, codexHooks);
  writeSettings(settings, withRevelio(settings.content, installedIn));
  const where = installedIn ? `in \`${posix(installedIn)}/\`` : "at the repo root";
  for (const name of ["CLAUDE.md", "AGENTS.md"]) {
    writeInstruction(repoRoot, name, instruction(`\`npx ${packageName} check\` ${where}`));
  }
  return {
    wrote: [".claude/skills/", ".claude/settings.json", "CLAUDE.md", ".agents/skills/", ".codex/hooks.json", "AGENTS.md"],
    installedIn,
    privateRemoved,
    fromFledgy: left.folder || left.command,
    fledgyPackageIn: dependencyIn(repoRoot, from, "fledgy"),
  };
}

// `packageIn` is where the app's dependency on Revelio was found,
// and `fledgyPackageIn` where one on Fledgy was, from the git root, which
// the Builder removes with npm.
// `commandKeptFor` is another checkout whose private install still needs the
// `git revelio` command.
export type Uninstalled = {
  removed: string[];
  knowledgeBase: boolean;
  packageIn: string | undefined;
  fledgyPackageIn: string | undefined;
  commandKeptFor: string | undefined;
};

// Removes what the install added, and a private install. The knowledge base is
// never deleted, and whatever is left of a private install stays hidden from
// git. `from` is the folder the command was run in, and `home` the Builder's
// home folder.
export function uninstall(repoRoot: string, from: string, home: string): Uninstalled {
  const settings = readSettings(repoRoot, ".claude/settings.json");
  const codex = readSettings(repoRoot, ".codex/hooks.json");
  const cleaned = withCodexHooks(codex.content, undefined);
  const removed: string[] = [];
  const links = codexSkillLinks(repoRoot).filter(link => link.ours);
  for (const link of links) fs.unlinkSync(link.file);
  if (links.length) removed.push(".agents/skills/");
  if (writeSettings(codex, cleaned)) removed.push(".codex/hooks.json");
  if (removeInstruction(repoRoot, "AGENTS.md")) removed.push("AGENTS.md");
  if (removeSkills(repoRoot)) removed.push(".claude/skills/");
  const left = leaveFledgy(repoRoot, home);
  if (left.folder) removed.push(`${fledgy.folder}/`);
  if (left.command) removed.push("git fledgy");
  const local = removePrivate(repoRoot, { keepHidden: true });
  if (local.had) removed.push(`${privateFolder}/`, ".claude/settings.local.json", "CLAUDE.local.md");
  if (local.command) removed.push(`git ${command}`);
  if (writeSettings(settings, withRevelio(settings.content, undefined))) removed.push(".claude/settings.json");
  if (removeInstruction(repoRoot, "CLAUDE.md")) removed.push("CLAUDE.md");
  // A folder left empty is one the install made.
  for (const folder of [".claude/skills", ".claude", ".agents/skills", ".agents", ".codex"]) {
    const full = path.join(repoRoot, folder);
    if (fs.existsSync(full) && fs.readdirSync(full).length === 0) fs.rmdirSync(full);
  }
  return {
    removed,
    knowledgeBase: fs.existsSync(path.join(repoRoot, "knowledge-base")),
    packageIn: dependencyIn(repoRoot, from, packageName),
    fledgyPackageIn: dependencyIn(repoRoot, from, "fledgy"),
    commandKeptFor: local.commandKeptFor,
  };
}

// Where the app depends on the npm package `name`, from the git root, as
// `npx` looks for it from `from`; undefined when it does not.
export function dependencyIn(repoRoot: string, from: string, name: string): string | undefined {
  const folder = folderWithPackage(repoRoot, from, name);
  return folder === undefined ? undefined : posix(path.relative(repoRoot, folder));
}

function instruction(check: string): string {
  return (
    "`knowledge-base/` describes this app for the person who ships it without reading the code. " +
    `After changing code, follow the \`maintain-knowledge-base\` skill, then run ${check} and fix what it reports before you stop.`
  );
}

// Every path a private install hides, from the git root.
function privatePaths(): string[] {
  return [
    `${privateFolder}/`,
    ...fs.readdirSync(skills).map((skill) => `.claude/skills/${skill}/`),
    ".claude/settings.local.json",
    "CLAUDE.local.md",
    "knowledge-base/",
  ];
}

// Removes the private install's own pieces. With `keepHidden`, what is left
// of it (the knowledge base, a file with the Builder's own lines) stays hidden
// from git; without it, only the Builder's personal files that are left stay
// hidden, so the knowledge base can be committed. Another checkout's private install keeps all it shares with this
// one: the alias, and everything the local exclude hides. Says whether there
// was a private install here, and what became of the `git revelio` command.
function removePrivate(repoRoot: string, { keepHidden }: { keepHidden: boolean }): { had: boolean; command: boolean; commandKeptFor: string | undefined } {
  const others = otherPrivateInstalls(repoRoot);
  const local = readSettings(repoRoot, ".claude/settings.local.json");
  const folder = path.join(repoRoot, privateFolder);
  const had = fs.existsSync(folder);
  fs.rmSync(folder, { recursive: true, force: true });
  const hook = writeSettings(local, withHook(local.content, "Stop", isOurs, undefined));
  const line = removeInstruction(repoRoot, "CLAUDE.local.md");
  const command = removeAlias(repoRoot, others);
  const hiding = hidesFromGit(repoRoot);
  const stillHidden = others.length > 0 ? privatePaths() : privatePaths().filter((p) => fs.existsSync(path.join(repoRoot, p)));
  if (hiding) hideFromGit(repoRoot, keepHidden ? stillHidden : []);
  if (hiding && !keepHidden) keepPersonalHidden(repoRoot);
  return { had: had || hook || line || hiding, command: command === "removed", commandKeptFor: command === "kept" ? others[0] : undefined };
}

// The package is looked for as `npx` looks for it: in `node_modules` of the
// folder the command is run in, then of each folder above it.
function folderWithPackage(repoRoot: string, from: string, name: string): string | undefined {
  for (let folder = from; ; folder = path.dirname(folder)) {
    if (fs.existsSync(path.join(folder, "node_modules", name, "package.json"))) return folder;
    if (folder === repoRoot || folder === path.dirname(folder)) return undefined;
  }
}

// An app that still depends on Fledgy is told how to move over.
function folderWithThePackage(repoRoot: string, from: string): string {
  const folder = folderWithPackage(repoRoot, from, packageName);
  if (folder !== undefined) return folder;
  if (folderWithPackage(repoRoot, from, "fledgy") !== undefined) {
    throw new Error(
      "This app depends on Fledgy, which is now Revelio. Nothing was written. To move over, run:\n" +
        `  npm uninstall fledgy && npm install -D ${packageName} && npx ${packageName} init\n` +
        "then commit what changed.",
    );
  }
  throw new Error(
    `${packageName} is not installed here, and Revelio installs in the app: ` +
      `run \`npm install -D ${packageName}\`, then \`npx ${packageName} init\` from the same folder, ` +
      "or `npm init revelio@latest`, which does both. Nothing was written.",
  );
}

// A skill folder is replaced whole, so a file dropped by an upgrade goes too.
function copySkills(repoRoot: string) {
  const to = path.join(repoRoot, ".claude", "skills");
  for (const skill of fs.readdirSync(skills)) {
    fs.rmSync(path.join(to, skill), { recursive: true, force: true });
    fs.cpSync(new URL(skill, skills), path.join(to, skill), { recursive: true });
  }
}

// Codex follows skill directory symlinks. A relative link travels with the checkout
// and keeps every reference in the three installed skills in sync across agents.
function codexSkillLinks(repoRoot: string) {
  return fs.readdirSync(skills).map(skill => {
    const file = path.join(repoRoot, ".agents", "skills", skill);
    const target = path.join("..", "..", ".claude", "skills", skill);
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    return { file, target, exists: !!stat, ours: stat?.isSymbolicLink() && fs.readlinkSync(file) === target };
  });
}

function removeSkills(repoRoot: string): boolean {
  let removed = false;
  for (const skill of fs.readdirSync(skills)) {
    const folder = path.join(repoRoot, ".claude", "skills", skill);
    removed ||= fs.existsSync(folder);
    fs.rmSync(folder, { recursive: true, force: true });
  }
  return removed;
}

type Hook = { type: string; command?: string; async?: boolean };
type HookGroup = { matcher?: string; hooks?: Hook[] };
type Settings = { hooks?: Record<string, HookGroup[]>; permissions?: { allow?: string[] } };
type SettingsFile = { file: string; before: string | undefined; content: Settings };

function readSettings(repoRoot: string, name: string): SettingsFile {
  const file = path.join(repoRoot, name);
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
  let content: Settings;
  try {
    content = JSON.parse(before ?? "{}") as Settings;
  } catch (error) {
    throw new Error(`${name} is not valid JSON and was left as it is: ${(error as Error).message}`);
  }
  if (!isRecord(content) || (content.hooks !== undefined && !isRecord(content.hooks))) {
    throw new Error(`${name} must contain a JSON object with hooks grouped by event. It was left as it is.`);
  }
  return { file, before, content };
}

function isRecord(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Writes the settings when they changed, keeping the file's indentation. A
// file left with nothing in it is removed. Says whether anything changed.
function writeSettings({ file, before }: SettingsFile, after: Settings): boolean {
  const empty = Object.keys(after).length === 0;
  if (before === undefined ? empty : JSON.stringify(JSON.parse(before)) === JSON.stringify(after)) return false;
  if (empty) {
    fs.rmSync(file);
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(after, null, before && /^\t/m.test(before) ? "\t" : 2) + "\n");
  }
  return true;
}

// How the Stop hook's command ends: the binary it runs, then the hook's name.
const hookEnd = `${command}" stop-hook`;

// Our Stop hook, or the one Fledgy wrote, which it replaces.
const isOurs = (hook: Hook) => !!(hook.command?.endsWith(hookEnd) || hook.command?.endsWith(fledgy.hookEnd));

// The hooks that record what the agent does, for the Overview in VS Code to show live, by the
// Claude Code event and the matcher they run on. Each runs `revelio activity` in the background,
// and never fails, so that Claude Code never shows a hook error nor waits for it.
const activityHooks: [event: string, matcher?: string][] = [
  ["UserPromptSubmit"],
  ["UserPromptExpansion"],
  ["PostToolUse", "Read|Write|Edit|Skill"],
  ["Notification", "permission_prompt|idle_prompt"],
  ["StopFailure"],
  ["SessionEnd"],
];
const isOurActivity = (hook: Hook) => hook.command?.includes(`${command}" activity`) ?? false;

// Lets the skills say which Area or Flow they work on without asking the Builder each time.
const progressRule = `Bash(npx ${packageName} progress *)`;

// Both hosts run hook commands from the session directory, which can be below the package.
function hookBinary(installedIn: string): string {
  const relative = path.posix.join(posix(installedIn), "node_modules", ".bin", command);
  const escaped = relative.replace(/["`$\\]/g, "\\$&");
  return `"$(git rev-parse --show-toplevel)/${escaped}"`;
}

function withCodexHooks(settings: Settings, installedIn: string | undefined): Settings {
  const binary = installedIn === undefined ? undefined : hookBinary(installedIn);
  const events: [event: string, args: string, matcher?: string][] = [
    ["Stop", "stop-hook --codex"],
    ["UserPromptSubmit", "activity --codex"],
    ["PermissionRequest", "activity --codex"],
    ["PostToolUse", "activity --codex", "^(Bash|apply_patch)$"],
    ["Interrupt", "activity --codex"],
    ["SessionEnd", "activity --codex"],
  ];
  let after = settings;
  for (const [event, args, matcher] of events) {
    const isInstalled = (hook: Hook) => hook.type === "command"
      && hook.command?.startsWith('"$(git rev-parse --show-toplevel)/') === true
      && hook.command.endsWith(`/node_modules/.bin/revelio" ${args}`);
    const hook = binary === undefined ? undefined : { type: "command", command: `${binary} ${args}` };
    after = withHook(after, event, isInstalled, hook, matcher);
  }
  return after;
}

// The settings with Revelio's hooks and rule pointing at the package installed in `installedIn`
// (from the git root), or without them when `installedIn` is undefined. The hooks find the
// binary through git, so they run whatever folder the session is in.
function withRevelio(settings: Settings, installedIn: string | undefined): Settings {
  const binary = installedIn === undefined ? undefined : hookBinary(installedIn);
  let after = withHook(settings, "Stop", isOurs, binary === undefined ? undefined : { type: "command", command: `${binary} stop-hook` });
  for (const [event, matcher] of activityHooks) {
    const hook = binary === undefined ? undefined : { type: "command", command: `${binary} activity 2>/dev/null || true`, async: true };
    after = withHook(after, event, isOurActivity, hook, matcher);
  }
  return withRule(after, progressRule, binary !== undefined);
}

// The settings with `hook` as our one hook on `event`, or with none when `hook` is undefined.
// Ours is found with `isOurHook`, and replaced in place, so a host's own order holds; any
// second one is dropped, so nothing runs twice. A group or an event left empty goes.
function withHook(settings: Settings, event: string, isOurHook: (hook: Hook) => boolean, hook: Hook | undefined, matcher?: string): Settings {
  const after = structuredClone(settings);
  const groups = after.hooks?.[event] ?? [];
  const kept = hook && groups.find((group) => group.hooks?.some(isOurHook));
  for (const group of groups) {
    if (group === kept) {
      let first = true;
      group.hooks = group.hooks!.flatMap((existing) => (!isOurHook(existing) ? [existing] : first ? ((first = false), [hook!]) : []));
      // A group that holds only ours runs on our matcher.
      if (group.hooks.length === 1) {
        if (matcher) group.matcher = matcher;
        else delete group.matcher;
      }
    } else group.hooks = group.hooks?.filter((existing) => !isOurHook(existing));
  }
  const left = groups.filter((group) => group.hooks === undefined || group.hooks.length > 0);
  if (hook && !kept) left.push({ ...(matcher && { matcher }), hooks: [hook] });
  if (left.length > 0) (after.hooks ??= {})[event] = left;
  else if (after.hooks) {
    delete after.hooks[event];
    if (Object.keys(after.hooks).length === 0) delete after.hooks;
  }
  return after;
}

// The settings with the permission rule allowed, or not.
function withRule(settings: Settings, rule: string, allowed: boolean): Settings {
  const after = structuredClone(settings);
  const allow = (after.permissions?.allow ?? []).filter((existing) => existing !== rule);
  if (allowed) allow.push(rule);
  if (allow.length > 0) (after.permissions ??= {}).allow = allow;
  else if (after.permissions) {
    delete after.permissions.allow;
    if (Object.keys(after.permissions).length === 0) delete after.permissions;
  }
  return after;
}

// Our instruction line, or the one Fledgy wrote, which it replaces.
const isOurLine = (line: string) => line.includes(marker) || line.includes(fledgy.marker);

// One line, ended by the marker, replaced in place on the next run.
function writeInstruction(repoRoot: string, name: string, text: string) {
  const line = `${text} ${marker}`;
  const file = path.join(repoRoot, name);
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const lines = before.split("\n");
  const at = lines.findIndex(isOurLine);
  const after =
    at >= 0
      ? lines.flatMap((existing, n) => (n === at ? [line] : isOurLine(existing) ? [] : [existing])).join("\n")
      : before + (before === "" ? "" : before.endsWith("\n") ? "\n" : "\n\n") + line + "\n";
  fs.writeFileSync(file, after);
}

// Takes the line out, with the blank line that set it apart. A file left
// empty is removed. Says whether the line was there.
function removeInstruction(repoRoot: string, name: string): boolean {
  const file = path.join(repoRoot, name);
  if (!fs.existsSync(file)) return false;
  const before = fs.readFileSync(file, "utf8");
  const lines = before.split("\n");
  if (!lines.some(isOurLine)) return false;
  const kept = lines.filter((line) => !isOurLine(line)).join("\n").replace(/\n+$/, "");
  if (kept.trim() === "") fs.rmSync(file);
  else fs.writeFileSync(file, kept + "\n");
  return true;
}

const blockStart = `# ${command}: hidden from git for a private install`;
const blockEnd = `# end ${command}`;

// Our lines in the local exclude, which git reads like a `.gitignore` that is
// never committed. They are kept between two markers and rewritten whole; no
// paths removes them.
function hideFromGit(repoRoot: string, paths: string[]) {
  const block = paths.length === 0 ? "" : [blockStart, ...paths.map((p) => `/${p}`), blockEnd].join("\n") + "\n";
  writeBlock(repoRoot, blockStart, blockEnd, block);
}

// The Builder's own `CLAUDE.local.md` and local settings are for them only,
// but git saw neither while a private install hid it. Once the private
// install is gone, those still there stay hidden, in a block of their own
// that nothing removes, so that git never shows them as new.
const personalPaths = [".claude/settings.local.json", "CLAUDE.local.md"];
const personalStart = `# ${command}: personal files, hidden from git since the private install`;
const personalEnd = `# ${command}: end of personal files`;

function keepPersonalHidden(repoRoot: string) {
  const paths = personalPaths.filter((p) => fs.existsSync(path.join(repoRoot, p)));
  const block = paths.length === 0 ? "" : [personalStart, ...paths.map((p) => `/${p}`), personalEnd].join("\n") + "\n";
  writeBlock(repoRoot, personalStart, personalEnd, block);
}

// Rewrites the block between `start` and `end` in the local exclude, at its
// end: an empty `block` removes it.
function writeBlock(repoRoot: string, start: string, end: string, block: string) {
  const { file, before, at, after } = excludeFile(repoRoot, start, end);
  const outside = at >= 0 ? before.slice(0, at) + before.slice(after) : before;
  const kept = outside === "" || outside.endsWith("\n") ? outside : outside + "\n";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, kept + block);
}

function hidesFromGit(repoRoot: string, start = blockStart, end = blockEnd): boolean {
  return excludeFile(repoRoot, start, end).at >= 0;
}

// The local exclude, and where the block between `start` and `end` starts
// and ends in it (`at` is -1 when it has none).
function excludeFile(repoRoot: string, start: string, end: string) {
  const file = path.resolve(repoRoot, git(repoRoot, "rev-parse", "--git-path", "info/exclude"));
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const at = before.indexOf(start);
  const close = at >= 0 ? before.indexOf(end, at) : -1;
  if (close < 0) return { file, before, at: -1, after: -1 };
  return { file, before, at, after: before.indexOf("\n", close) < 0 ? before.length : before.indexOf("\n", close) + 1 };
}

// Removes the alias noted under `owned` when it is still the one written
// there and no other checkout's private install (`usedBy`) needs it. Says
// whether it was removed or kept for another; undefined when there was none.
function removeAlias(
  repoRoot: string,
  usedBy: string[],
  { key, owned: ownedAt }: { key: string; owned: string } = { key: aliasKey, owned: ownedKey },
): "removed" | "kept" | undefined {
  const owned = gitConfig(repoRoot, "--local", "--get", ownedAt);
  if (owned === undefined) return undefined;
  const ours = gitConfig(repoRoot, "--local", "--get", key) === owned;
  if (ours && usedBy.length > 0) return "kept";
  git(repoRoot, "config", "--local", "--unset", ownedAt);
  if (!ours) return undefined;
  git(repoRoot, "config", "--local", "--unset", key);
  return "removed";
}

// Takes a Fledgy install over, in this checkout. Its Stop hook and its
// instruction line are replaced by the Revelio ones where they are written.
// Here go its folder, its `git fledgy` alias and its lines in the local
// exclude, which become Revelio's, so whatever they hid stays hidden. The
// Builder's history and QA Results move to Revelio's folder in `home`. The
// alias and the exclude are shared with the other checkouts of the repo, so
// they are left while another checkout still has a Fledgy install. Says
// whether there was a Fledgy folder here, and whether `git fledgy` is gone.
function leaveFledgy(repoRoot: string, home: string): { folder: boolean; command: boolean } {
  moveAppData(repoRoot, home);
  const folder = path.join(repoRoot, fledgy.folder);
  const had = fs.existsSync(folder);
  fs.rmSync(folder, { recursive: true, force: true });
  if (otherCheckoutsWith(repoRoot, fledgy.folder).length > 0) return { folder: had, command: false };
  const command = removeAlias(repoRoot, [], { key: fledgy.aliasKey, owned: fledgy.ownedKey }) === "removed";
  if (hidesFromGit(repoRoot, fledgy.blockStart, fledgy.blockEnd)) {
    writeBlock(repoRoot, fledgy.blockStart, fledgy.blockEnd, "");
    if (!hidesFromGit(repoRoot)) hideFromGit(repoRoot, privatePaths());
  }
  return { folder: had, command };
}

// Fledgy kept a Builder's history and QA Results for the repo in
// `~/.fledgy/<first commit>/`. They move to Revelio's folder, unless Revelio
// already has one for the repo.
function moveAppData(repoRoot: string, home: string) {
  const to = appDataDirectory(repoRoot, home);
  if (!to) return;
  const from = path.join(home, fledgy.folder, path.basename(to));
  if (!fs.existsSync(from) || fs.existsSync(to)) return;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
  const fledgyHome = path.dirname(from);
  if (fs.readdirSync(fledgyHome).length === 0) fs.rmdirSync(fledgyHome);
}

// The other checkouts of this repo, linked worktrees, that have a private
// install. They share the local git config and the local exclude with this
// one.
function otherPrivateInstalls(repoRoot: string): string[] {
  return otherCheckoutsWith(repoRoot, privateFolder);
}

// The other checkouts of this repo that have `folder` at their root. A
// checkout whose folder cannot be found, but which git has not marked as
// gone, counts as having one, to be safe.
function otherCheckoutsWith(repoRoot: string, folder: string): string[] {
  const here = fs.realpathSync(repoRoot);
  return git(repoRoot, "worktree", "list", "--porcelain")
    .split(/\n\n+/)
    .flatMap((block) => {
      const lines = block.split("\n");
      const at = lines.find((line) => line.startsWith("worktree "))?.slice("worktree ".length);
      if (!at || lines.includes("bare") || lines.some((line) => /^prunable( |$)/.test(line))) return [];
      if (!fs.existsSync(at)) return [at];
      const real = fs.realpathSync(at);
      return real !== here && fs.existsSync(path.join(real, folder)) ? [real] : [];
    });
}

// A git setting, or undefined when there is none.
function gitConfig(repoRoot: string, ...args: string[]): string | undefined {
  const run = spawnSync("git", ["config", ...args], { cwd: repoRoot, encoding: "utf8" });
  if (run.status === 1) return undefined;
  if (run.status !== 0) throw new Error(`git config ${args.join(" ")} failed:\n${run.stderr}`);
  return run.stdout.replace(/\n$/, "");
}

function git(repoRoot: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trim();
}

const posix = (relative: string) => relative.split(path.sep).join("/");
