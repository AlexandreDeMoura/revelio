// Reads `knowledge-base/` for the two views of it: the web view (`src/view.ts`) and the
// VS Code extension's view (`packages/vscode-extension`), which bundles this file.
import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { shapeFlags } from "./flags.js";
import type { Actor, Area, FlowFile, KnowledgeBase, KnowledgeBaseRead, Part, Path } from "./knowledge-base.js";

// One reader per view host. Keep the last readable version of each file in
// that checkout, so it can still be shown while the agent writes it.
export function knowledgeBaseReader() {
  let last: KnowledgeBase | undefined;
  return (repoRoot: string): KnowledgeBaseRead => {
    const read = readKnowledgeBase(repoRoot, last?.repo.root === repoRoot ? last : undefined);
    last = read.knowledgeBase;
    return read;
  };
}

export function readKnowledgeBase(repoRoot: string, last?: KnowledgeBase): KnowledgeBaseRead {
  const problems: KnowledgeBaseRead["problems"] = [];
  const knowledgeBase: KnowledgeBase = {
    repo: { name: path.basename(repoRoot), root: repoRoot },
    actors: readYaml("actors.yaml", last?.actors, false, readActors) ?? {},
    areas: readYaml("areas.yaml", last?.areas, false, readAreas) ?? {},
    flows: readById("flows", last?.flows, readFlow),
    parts: readById("parts", last?.parts, readPart),
  };
  return { knowledgeBase, problems };

  function report(file: string, error: unknown) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    problems.push({ file: `knowledge-base/${file}`, detail });
  }

  function readYaml<Out>(file: string, previous: Out | undefined, listed: boolean, shape: (content: unknown) => Out): Out | undefined {
    try {
      const content: unknown = parse(fs.readFileSync(path.join(repoRoot, "knowledge-base", file), "utf8"));
      if (content === null) throw new Error("This file is empty.");
      const value = shape(content);
      // YAML aliases can describe cycles. A file still has to go over the wire on its own.
      JSON.stringify(value);
      return value;
    } catch (error) {
      if (!listed && missing(error)) return undefined;
      report(file, error);
      return previous;
    }
  }

  // Every `.yaml` file under `dir`, keyed by its id: its path from `dir`
  // without the extension.
  function readById<Out>(
    dir: string,
    previous: Record<string, Out | undefined> | undefined,
    shape: (content: unknown) => Out,
  ): Record<string, Out | undefined> {
    let files: string[];
    try {
      files = fs.readdirSync(path.join(repoRoot, "knowledge-base", dir), { recursive: true, encoding: "utf8" });
    } catch (error) {
      if (missing(error)) return {};
      report(dir, error);
      return previous ?? {};
    }
    const items: [string, Out][] = [];
    for (const file of files.filter((file) => file.endsWith(".yaml")).sort()) {
      const relative = file.split(path.sep).join("/");
      const id = relative.slice(0, -5);
      const value = readYaml(`${dir}/${relative}`, previous && Object.hasOwn(previous, id) ? previous[id] : undefined, true, shape);
      if (value !== undefined) items.push([id, value]);
    }
    return Object.fromEntries(items);
  }
}

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

// Only check the shape the views consume. References and Anchors may point
// to files that are still being written. The Deterministic Check checks those.
const fields = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) => typeof value === "string";
const hasText = (value: Record<string, unknown>, ...keys: string[]) => keys.every((key) => text(value[key]));
const named = (value: unknown) => fields(value) && hasText(value, "name", "is");
const optional = (value: unknown, test: (value: unknown) => boolean) => value == null || test(value);
const list = (value: unknown, test: (item: unknown) => boolean) => Array.isArray(value) && value.every(test);
const entries = (value: unknown, test: (item: unknown) => boolean) => fields(value) && Object.values(value).every(test);

function readActors(value: unknown): Record<string, Actor> {
  if (!entries(value, named)) throw new Error("Expected Actors with a name and description.");
  return value as Record<string, Actor>;
}

function readAreas(value: unknown): Record<string, Area> {
  if (!entries(value, (area) => fields(area) && named(area) && optional(area.flows_to_write, (flows) => entries(flows, named))))
    throw new Error("Expected Areas and Flows to write with a name and description.");
  return value as Record<string, Area>;
}

function readPart(value: unknown): Part {
  if (!fields(value) || !named(value)) throw new Error("Expected a Part with a name and description.");
  if (!list(value.anchors, (anchor) => fields(anchor) && hasText(anchor, "label", "at") &&
      (anchor.side === "screen" || anchor.side === "backend"))) throw new Error("Expected a list of Anchors.");
  return value as Part;
}

function readFlow(value: unknown) {
  if (!fields(value) || !hasText(value, "name", "area", "actor", "goal", "trigger", "outcome"))
    throw new Error("Expected a Flow with a name, Area, Actor, goal, trigger and outcome.");
  if (!optional(value.preconditions, (preconditions) => list(preconditions, (pre) =>
    text(pre) || (fields(pre) && text(pre.so_that) && (Object.hasOwn(pre, "flow") ? text(pre.flow) : text(pre.flow_to_write))))))
    throw new Error("Expected a list of preconditions.");
  readPath(value, "main path");
  if (value.variants !== undefined) {
    if (!Array.isArray(value.variants)) throw new Error("Expected a list of Variants.");
    for (const variant of value.variants) {
      if (!fields(variant) || !hasText(variant, "id", "name", "diverges_at", "when", "outcome"))
        throw new Error("Expected a Variant with an id, name, Step it diverges at, condition and outcome.");
      readPath(variant, `Variant "${variant.id}"`);
    }
  }
  const { outcome, steps, qa, variants, flags: listed, ...facts } = value as FlowFile;
  // A malformed Flag is left out alone: its Flow and the other Flags stay readable.
  const { flags, unreadable } = shapeFlags(listed);
  return {
    ...facts,
    paths: paths({ outcome, steps, qa, variants }),
    ...(flags.length ? { flags: flags.map(({ flag }) => flag) } : {}),
    // Always set, so that a field of this name in the file is not taken for it.
    unreadableFlags: unreadable.length ? unreadable : undefined,
  };
}

function readPath(value: Record<string, unknown>, name: string) {
  if (!Array.isArray(value.steps) || !value.steps.length || !value.steps.every((step) =>
    fields(step) && text(step.id) && ["does", "sees", "system"].every((key) => optional(step[key], text)) &&
    (step.parts === undefined || list(step.parts, text))))
    throw new Error(`Expected Steps on the ${name}.`);
  const { qa } = value;
  if (!fields(qa) || !list(qa.setup, text) ||
      !list(qa.steps, (step) => fields(step) && hasText(step, "do", "expect") && (step.id === undefined || text(step.id))))
    throw new Error(`Expected a Manual QA Check on the ${name}.`);
}

// A Variant file holds only the Steps from where it diverges; the Steps it
// shares with the main path are put back in front, so every path reads whole.
export function paths({ outcome, steps, qa, variants = [] }: Pick<FlowFile, "outcome" | "steps" | "qa" | "variants">): Path[] {
  return [
    { id: "main", name: "Main path", outcome, steps, qa },
    ...variants.map(({ diverges_at, steps: own, ...variant }) => {
      const at = steps.findIndex((step) => step.id === diverges_at);
      if (at === -1) return { ...variant, steps: own };
      const shared = steps.slice(0, at).map((step) => ({ ...step, shared: true as const }));
      return { ...variant, divergesAt: at, steps: [...shared, ...own] };
    }),
  ];
}
