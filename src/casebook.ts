// The Casebook of one Builder for one app: their Rulings and Undecided Cases. It is personal and
// never committed, so it lives in the Builder's home folder, beside their QA Results.
import fs from "node:fs";
import path from "node:path";
import { changedAt, type Casebook, type CasebookEntry } from "./case.js";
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
    if (!isEntry(entry)) throw new Error(`The Case ${id} is not whole.`);
  }
  return content.cases as Casebook;
}

// Writes the entry of one Case, or removes it with null. `was` is when the entry the change starts
// from last changed, null when there was none. When another window changed it since, nothing is written.
export function changeCasebook(file: string, id: string, to: CasebookEntry | null, was: string | null): boolean {
  const cases = Object.entries(readCasebook(file));
  // What could not be read again must not be written: it would close the whole Casebook.
  if (to && !isEntry(to)) throw new Error("This Case is not whole.");
  const kept = cases.find(([other]) => other === id)?.[1];
  if ((kept ? changedAt(kept) : null) !== was) return false;
  const next = [...cases.filter(([other]) => other !== id), ...(to ? [[id, to] as const] : [])];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Written beside and moved into place, so a stop half-way leaves the old file whole.
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ cases: Object.fromEntries(next) }, null, 2) + "\n");
  fs.renameSync(`${file}.tmp`, file);
  return true;
}

// An empty text is fine: the view reads a Part or a Flow that has one.
const isText = (value: unknown): value is string => typeof value === "string";
const texts = (from: unknown, ...names: string[]): from is Fields => isFields(from) && names.every((name) => isText(from[name]));
const list = (value: unknown, test: (item: unknown) => boolean) => Array.isArray(value) && value.every(test);
const absentOr = (value: unknown, test: (value: unknown) => boolean) => value === undefined || test(value);

// What the page shows of an entry, so that a Casebook changed by hand cannot break it.
function isEntry(entry: unknown): entry is CasebookEntry {
  return isFields(entry) && isDate(entry.date) && isCase(entry.seen) && absentOr(entry.ruling, isRuling) && absentOr(entry.followUp, isFollowUp);
}

const isDate = (value: unknown) => isText(value) && !Number.isNaN(Date.parse(value));

function isFollowUp(followUp: unknown): boolean {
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
