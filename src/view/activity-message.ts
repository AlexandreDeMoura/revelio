// What the agent, the Stop hook and the terminal did in the app open in VS Code, read from the
// activity events Revelio records in the Builder's home folder, with what Claude Code says of its
// sessions and what the Mapping record says while the app is mapped.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { activityFolder, readActivity } from "../activity.js";
import type { ExtensionMessage, MappingRecord, SessionStatus } from "./messages.js";

// The webview keeps no more than this many events, the newest.
const EVENTS_SENT = 500;

type ActivityMessage = Extract<ExtensionMessage, { type: "activity" }>;

// `appRoot` is the folder open in VS Code, or undefined when none is. `home` is the Builder's home
// folder. `sessions` is what Claude Code said last, or null.
export function activityMessage(
  appRoot: string | undefined,
  home: string,
  sessions: Record<string, SessionStatus> | null,
): ActivityMessage {
  if (!appRoot) return { type: "activity", events: [], sessions, mapping: null };
  return checkoutActivity(appRoot, activityFolder(appRoot, home), checkoutOf(appRoot), sessions);
}

export function checkoutActivity(
  appRoot: string, folder: string | undefined, checkout: string | undefined,
  sessions: Record<string, SessionStatus> | null,
): ActivityMessage {
  const events = folder && checkout ? readActivity(folder, checkout).slice(-EVENTS_SENT) : [];
  return { type: "activity", events, sessions, mapping: readMappingRecord(appRoot) };
}

// The checkout's folder, as Revelio's commands record it: the git root, with links resolved.
export function checkoutOf(appRoot: string): string | undefined {
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: appRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return fs.realpathSync(top.trim());
  } catch {
    return undefined;
  }
}

function readMappingRecord(appRoot: string): MappingRecord | null {
  try {
    return mappingRecord(fs.readFileSync(path.join(appRoot, "knowledge-base", "mapping-record.md"), "utf8"));
  } catch {
    return null;
  }
}

// The Areas and their States, from the record's table with an Area and a State column, and the
// Area of each file in the `In` column of its table of Entry points, as the `map-the-app` skill
// writes them.
export function mappingRecord(text: string): MappingRecord {
  const record: MappingRecord = { areas: [], files: {} };
  for (const table of tables(text)) {
    const column = (name: string) => table.header.findIndex((cell) => cell.toLowerCase() === name);
    const [area, state, file] = [column("area"), column("state"), column("in")];
    if (area < 0) continue;
    for (const row of table.rows) {
      const name = row[area];
      if (!name) continue;
      if (state >= 0) record.areas.push({ name, state: row[state] ?? "" });
      const declaredIn = file >= 0 ? row[file]?.replace(/^`|`$/g, "") : undefined;
      if (declaredIn) record.files[declaredIn] = name;
    }
  }
  return record;
}

// Every Markdown table: its header's cells, then its rows' cells, after the line of dashes.
function tables(text: string): { header: string[]; rows: string[][] }[] {
  const found: { header: string[]; rows: string[][] }[] = [];
  const lines = text.split("\n");
  for (let n = 0; n + 1 < lines.length; n++) {
    if (!isRow(lines[n]!) || !/^\s*\|[\s:|-]+\|\s*$/.test(lines[n + 1]!)) continue;
    const table = { header: cells(lines[n]!), rows: [] as string[][] };
    for (n += 2; n < lines.length && isRow(lines[n]!); n++) table.rows.push(cells(lines[n]!));
    found.push(table);
  }
  return found;
}

const isRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
