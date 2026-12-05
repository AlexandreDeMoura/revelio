// Turns the knowledge base the extension sends into what the Overview shows, as the map or as the
// list: how far the map has come, each Area with its Flows and its Flows to write, the Parts of
// each Flow, which Flow is needed before which, which Flows are new, and what to map next.
import type { KnowledgeBase } from "../../src/messages";

// What the Overview's Check it in the terminal runs, in the folder that has the Revelio package.
export const checkCommand = "npx revelio-ai check";
// Installs Revelio, in the folder with the app's package.json. `@latest`: npm runs the copy of
// create-revelio it keeps from an earlier `npm init revelio`, however old, when no version is named.
export const installCommand = "npm init revelio@latest";

export type OverviewFlow = {
  id: string;
  name: string;
  actor: string;
  // The ids of the Parts its Steps name, on its main path and its Variants, once each.
  parts: string[];
  // The names of the Flows, written or to write, its preconditions name.
  needs: string[];
  // The names of the written Flows whose preconditions name it.
  neededBy: string[];
  // Whether its file is new: git has it not tracked yet, or added and not committed.
  isNew: boolean;
};

export type OverviewFlowToWrite = {
  id: string;
  name: string;
  is: string;
  // How many written Flows name it in their preconditions.
  dependents: number;
  // The one Flow to write to start with: the one the most written Flows depend on.
  startHere: boolean;
};

export type OverviewArea = { id: string; name: string; flows: OverviewFlow[]; toWrite: OverviewFlowToWrite[] };

export type Overview = {
  app: string;
  // How many Flows are written, and how many are Flows to write.
  written: number;
  toWrite: number;
  // How many of the written Flows are new: their file is not committed yet.
  newFlows: number;
  // Every Area of areas.yaml, in its order, even one with no Flow, then the Areas a Flow names that areas.yaml lacks.
  areas: OverviewArea[];
  next: {
    // The Flows to write that written Flows depend on, the most depended on first, with the name of their Area.
    flowsToWrite: (OverviewFlowToWrite & { area: string })[];
    // Each Area with Flows to write that `flowsToWrite` does not name, and how many.
    areasLeft: { area: string; toWrite: number }[];
  };
  // "Needed before": `from` is a Flow, written or to write, that the precondition of the written Flow `to` names. By id.
  links: { from: string; to: string }[];
};

// `newFlows` holds the ids of the Flows whose file git sees as new, as the extension sends them.
export function toOverview(kb: KnowledgeBase, newFlows: readonly string[] = []): Overview {
  const flowIds = Object.keys(kb.flows).filter((id) => kb.flows[id]);
  const flow = (id: string) => kb.flows[id]!;
  const areaIds = [...new Set([...Object.keys(kb.areas), ...flowIds.map((id) => flow(id).area)])];
  const areaName = (id: string) => kb.areas[id]?.name ?? id;
  const isNew = new Set(newFlows);

  // The name of every Flow, written or to write, by id.
  const names = new Map<string, string>();
  for (const area of Object.values(kb.areas))
    for (const [id, entry] of Object.entries(area.flows_to_write ?? {})) names.set(id, entry?.name ?? id);
  for (const id of flowIds) names.set(id, flow(id).name);

  const links = flowIds.flatMap((to) => needed(kb, to, names).map((from) => ({ from, to })));
  const linksTo = (from: string) => links.filter((link) => link.from === from).map((link) => link.to);

  const toWriteOf = (areaId: string) =>
    Object.entries(kb.areas[areaId]?.flows_to_write ?? {}).map(([id, entry]) => ({
      id,
      name: entry?.name ?? id,
      is: entry?.is ?? "",
      dependents: linksTo(id).length,
      startHere: false,
    }));
  const areas: OverviewArea[] = areaIds.map((areaId) => ({
    id: areaId,
    name: areaName(areaId),
    flows: flowIds
      .filter((id) => flow(id).area === areaId)
      .map((id) => ({
        id,
        name: flow(id).name,
        actor: kb.actors[flow(id).actor]?.name ?? flow(id).actor,
        parts: partsOf(kb, id),
        needs: needed(kb, id, names).map((other) => names.get(other)!),
        neededBy: linksTo(id).map((other) => names.get(other)!),
        isNew: isNew.has(id),
      })),
    toWrite: toWriteOf(areaId),
  }));

  // The most depended on first; on a tie, the order of areas.yaml, since the sort keeps it.
  const depended = areas
    .flatMap((area) => area.toWrite.map((entry) => ({ entry, area: area.name })))
    .filter(({ entry }) => entry.dependents > 0)
    .sort((a, b) => b.entry.dependents - a.entry.dependents);
  if (depended[0]) depended[0].entry.startHere = true;
  const named = new Set(depended.map(({ entry }) => entry.id));

  return {
    app: kb.repo.name,
    written: flowIds.length,
    toWrite: areas.reduce((sum, area) => sum + area.toWrite.length, 0),
    newFlows: flowIds.filter((id) => isNew.has(id)).length,
    areas,
    next: {
      flowsToWrite: depended.map(({ entry, area }) => ({ ...entry, area })),
      areasLeft: areas
        .map((area) => ({ area: area.name, toWrite: area.toWrite.filter((entry) => !named.has(entry.id)).length }))
        .filter((left) => left.toWrite > 0),
    },
    links,
  };
}

// The ids of the Flows, written or to write, that the preconditions of the written Flow `id` name,
// once each. A precondition that names a Flow the knowledge base lacks is left out.
function needed(kb: KnowledgeBase, id: string, names: Map<string, string>): string[] {
  const ids = (kb.flows[id]?.preconditions ?? []).flatMap((pre) =>
    typeof pre === "string" ? [] : "flow" in pre ? [pre.flow] : [pre.flow_to_write],
  );
  return [...new Set(ids)].filter((other) => names.has(other));
}

// The ids of the Parts the Steps of the written Flow `id` name, on every path, once each, when the knowledge base has them.
function partsOf(kb: KnowledgeBase, id: string): string[] {
  const named = kb.flows[id]!.paths.flatMap((path) => path.steps.flatMap((step) => step.parts ?? []));
  return [...new Set(named)].filter((part) => kb.parts[part]);
}

// What the Overview puts in the agent's chat to write the Flows to write: all of them, one Area
// at a time, or the one it names.
export function writePrompt(flowToWrite?: string): string {
  return flowToWrite === undefined ? "/map-the-app" : `/map-the-app Write the Flow to write “${flowToWrite}”.`;
}
