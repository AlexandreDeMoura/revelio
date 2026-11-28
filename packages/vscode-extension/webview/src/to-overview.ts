// Turns the knowledge base the extension sends into what the Overview shows: how far the map has
// come, what is still to write, and the Areas with their Flows.
import type { KnowledgeBase } from "../../src/messages";

export type OverviewFlow = { id: string; name: string; actor: string };

export type OverviewArea = {
  id: string;
  name: string;
  flows: OverviewFlow[];
  // How many Flows to write it names.
  toWrite: number;
};

// A Flow to write that written Flows depend on: their preconditions name it.
export type WaitedFlowToWrite = { id: string; name: string; dependents: number };

export type Overview = {
  app: string;
  // How many Flows are written, and how many are Flows to write.
  written: number;
  toWrite: number;
  // Every Area of areas.yaml, in its order, even one with no Flow, then the Areas a Flow names that areas.yaml lacks.
  areas: OverviewArea[];
  // The most depended on first.
  waited: WaitedFlowToWrite[];
};

export function toOverview(kb: KnowledgeBase): Overview {
  const flowIds = Object.keys(kb.flows).filter((id) => kb.flows[id]);
  const flow = (id: string) => kb.flows[id]!;
  const areaIds = [...new Set([...Object.keys(kb.areas), ...flowIds.map((id) => flow(id).area)])];
  const areas = areaIds.map((areaId) => ({
    id: areaId,
    name: kb.areas[areaId]?.name ?? areaId,
    flows: flowIds
      .filter((id) => flow(id).area === areaId)
      .map((id) => ({ id, name: flow(id).name, actor: kb.actors[flow(id).actor]?.name ?? flow(id).actor })),
    toWrite: Object.keys(kb.areas[areaId]?.flows_to_write ?? {}).length,
  }));

  const waited = Object.values(kb.areas)
    .flatMap((area) => Object.entries(area.flows_to_write ?? {}))
    .map(([id, entry]) => ({
      id,
      name: entry?.name ?? id,
      dependents: flowIds.filter((fid) =>
        (flow(fid).preconditions ?? []).some((pre) => typeof pre === "object" && "flow_to_write" in pre && pre.flow_to_write === id),
      ).length,
    }))
    .filter((entry) => entry.dependents > 0)
    .sort((a, b) => b.dependents - a.dependents);

  return {
    app: kb.repo.name,
    written: flowIds.length,
    toWrite: areas.reduce((sum, area) => sum + area.toWrite, 0),
    areas,
    waited,
  };
}

// What the Overview puts in the agent's chat to write the Flows to write: all of them, one Area
// at a time, or the one it names.
export function writePrompt(flowToWrite?: string): string {
  return flowToWrite === undefined ? "/map-the-app" : `/map-the-app Write the Flow to write “${flowToWrite}”.`;
}
