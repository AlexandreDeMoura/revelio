// The Casebook of one Builder for one app: their Rulings and Undecided Cases. It is personal and
// never committed, so it lives in the Builder's home folder, beside their QA Results.
import fs from "node:fs";
import path from "node:path";
import { changedAt, type Casebook, type CasebookEntry, type FollowUp } from "./case.js";
import { isFields, type Fields } from "./flags.js";
import { appDataDirectory } from "./qa-results.js";
import { handoffTargets } from "./view/handoff.js";

export function casebookFile(repoRoot: string, home: string): string | undefined {
  const directory = appDataDirectory(repoRoot, home);
  return directory && path.join(directory, "casebook.json");
}

// Throws when the file is there and cannot be read whole.
export function readCasebook(file: string): Casebook {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
  const content: unknown = JSON.parse(text);
  if (!isFields(content) || !isFields(content.cases)) throw new Error("This is not a Casebook.");
  for (const [id, entry] of Object.entries(content.cases)) {
    if (!isCasebookEntry(entry)) throw new Error(`The Case ${id} is not whole.`);
  }
  return content.cases as Casebook;
}

// Writes the entry of one Case, or removes it with null. `was` is when the entry the change starts
// from last changed, null when there was none. When another window changed it since, nothing is written.
export function changeCasebook(file: string, id: string, to: CasebookEntry | null, was: string | null): boolean {
  if (to && !isCasebookEntry(to)) throw new Error("This Case is not whole.");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Both hosts may write at once. Claim the replacement file before reading the Casebook.
  const lock = file + ".lock";
  let handle: number;
  try {
    handle = fs.openSync(lock, "wx", 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      throw new Error(`Another view is saving your Casebook. Try again. If this persists after closing all views, remove ${lock}.`);
    throw error;
  }
  let replaced = false;
  try {
    const cases = Object.entries(readCasebook(file));
    const kept = cases.find(([other]) => other === id)?.[1];
    if ((kept ? changedAt(kept) : null) !== was) return false;
    const next = [...cases.filter(([other]) => other !== id), ...(to ? [[id, to] as const] : [])];
    fs.writeFileSync(handle, JSON.stringify({ cases: Object.fromEntries(next) }, null, 2) + "\n");
    fs.renameSync(lock, file);
    replaced = true;
    return true;
  } finally {
    fs.closeSync(handle);
    if (!replaced) fs.unlinkSync(lock);
  }
}

// An empty text is fine: the view reads a Part or a Flow that has one.
const isText = (value: unknown): value is string => typeof value === "string";
const texts = (from: unknown, ...names: string[]): from is Fields => isFields(from) && names.every((name) => isText(from[name]));
const list = (value: unknown, test: (item: unknown) => boolean) => Array.isArray(value) && value.every(test);
const absentOr = (value: unknown, test: (value: unknown) => boolean) => value === undefined || test(value);

// What the page shows of an entry, so that a Casebook changed by hand cannot break it.
export function isCasebookEntry(entry: unknown): entry is CasebookEntry {
  return isFields(entry) && isDate(entry.date) && isCase(entry.seen) && absentOr(entry.ruling, isRuling) && absentOr(entry.followUp, isFollowUp);
}

const isDate = (value: unknown) => isText(value) && !Number.isNaN(Date.parse(value));

export function isFollowUp(followUp: unknown): followUp is FollowUp {
  return isFields(followUp) && isDate(followUp.date) && absentOr(followUp.prompt, isText) &&
    absentOr(followUp.handedTo, (to) => handoffTargets.some((target) => target === to));
}

function isRuling(ruling: unknown): boolean {
  if (!isFields(ruling)) return false;
  const judged = (value: unknown) => value === "fine" || value === "defect";
  switch (ruling.kind) {
    case "bug": return ruling.severity === "low" || ruling.severity === "medium" || ruling.severity === "high";
    case "split": return judged(ruling.a) && judged(ruling.b) && isText(ruling.condition);
    default: return ruling.kind === "intended" || ruling.kind === "repro";
  }
}

function isCase(seen: unknown): boolean {
  if (!texts(seen, "title", "mapped_at", "why")) return false;
  const { source, walkthrough, two_contexts: two, quotes, parts, missing, drafts } = seen;
  return texts(source, "flow", "flowName") && ["step", "variant", "variantName"].every((name) => absentOr(source[name], isText)) &&
    texts(walkthrough, "moment") && list(walkthrough.steps, isText) &&
    absentOr(two, (two) => texts(two, "behavior") && texts(two.a, "title", "text") && texts(two.b, "title", "text") && list(two.conditions, isText)) &&
    list(quotes, (quote) => texts(quote, "flow", "flowName", "step", "field", "quote") &&
      ["variant", "variantName", "note"].every((name) => absentOr(quote[name], isText))) &&
    list(parts, (part) => texts(part, "id", "name", "is") && absentOr(part.note, isText) &&
      list(part.anchors, (anchor) => texts(anchor, "label", "at", "side"))) &&
    list(missing, isText) &&
    texts(drafts, "expected", "intended") && texts(drafts.repro, "observe") && list(drafts.repro.steps, isText);
}
