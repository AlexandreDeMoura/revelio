// Turns the knowledge base the extension sends into what the toolbar finds and the Flow page's
// breadcrumb menus list: each Area with its Flows and its Flows to write, and every Flow and Part
// that "Go to a Flow or Part" can open.
import type { FlowChange, KnowledgeBase } from "../../src/messages";
import { ago, flowOrder } from "./to-flow";

export type NavFlow = {
  id: string;
  name: string;
  // How many Steps its main path has, and how many Variants it has.
  steps: number;
  variants: number;
  // How long ago the last commit that changed it was, once git has said.
  changed?: string;
};

// The names of its Flows to write: they have no page to open.
export type NavArea = { id: string; name: string; flows: NavFlow[]; toWrite: string[] };

// What "Go to a Flow or Part" can open. `where` is what the row says after the name: a Flow's
// Area, or the Flow a Part is in. A Part opens on its Flow's page, open at the first Step that
// names it, on the main path when it does, else on the first Variant that does.
export type SearchEntry =
  | { kind: "flow"; name: string; where: string; flow: string }
  | { kind: "part"; name: string; where: string; flow: string; path: string; step: number; part: string };

// An entry whose name has the text typed, with its name cut around the first place it does.
export type Hit = { entry: SearchEntry; before: string; match: string; after: string };

// Every Area of areas.yaml, in its order, even one with no Flow, then the Areas a Flow names that
// areas.yaml lacks. `changes` is what git said of each Flow, once the extension has sent it.
export function toNavigation(kb: KnowledgeBase, changes?: Record<string, FlowChange> | null, now = Date.now()): NavArea[] {
  const order = flowOrder(kb);
  const areaIds = [...new Set([...Object.keys(kb.areas), ...order.map((id) => kb.flows[id]!.area)])];
  return areaIds.map((areaId) => ({
    id: areaId,
    name: kb.areas[areaId]?.name ?? areaId,
    flows: order
      .filter((id) => kb.flows[id]!.area === areaId)
      .map((id) => {
        const flow = kb.flows[id]!;
        const last = changes?.[id]?.last;
        return {
          id,
          name: flow.name,
          steps: flow.paths[0]?.steps.length ?? 0,
          variants: Math.max(flow.paths.length - 1, 0),
          ...(last && { changed: ago(last.date, now) }),
        };
      }),
    toWrite: Object.entries(kb.areas[areaId]?.flows_to_write ?? {}).map(([id, entry]) => entry?.name ?? id),
  }));
}

// Every Flow, in the order of the Overview, then each Part once for each Flow that names it.
export function searchEntries(kb: KnowledgeBase): SearchEntry[] {
  const order = flowOrder(kb);
  const areaName = (id: string) => kb.areas[id]?.name ?? id;
  const flows: SearchEntry[] = order.map((id) => ({ kind: "flow", name: kb.flows[id]!.name, where: areaName(kb.flows[id]!.area), flow: id }));
  const parts = order.flatMap((id) => {
    const flow = kb.flows[id]!;
    const found = new Map<string, { path: string; step: number }>();
    for (const path of flow.paths)
      path.steps.forEach((step, i) => {
        for (const part of step.parts ?? []) if (!found.has(part)) found.set(part, { path: path.id, step: i });
      });
    return [...found]
      .filter(([part]) => kb.parts[part])
      .map(([part, at]): SearchEntry => ({ kind: "part", name: kb.parts[part]!.name, where: flow.name, flow: id, ...at, part }));
  });
  return [...flows, ...parts];
}

// The Flows and the Parts whose name has `query`, whatever its case. All of them when it is blank.
export function findHits(entries: SearchEntry[], query: string): { flows: Hit[]; parts: Hit[] } {
  const text = query.trim().toLowerCase();
  const hits = entries.flatMap((entry): Hit[] => {
    const at = entry.name.toLowerCase().indexOf(text);
    if (at < 0) return [];
    const end = at + text.length;
    return [{ entry, before: entry.name.slice(0, at), match: entry.name.slice(at, end), after: entry.name.slice(end) }];
  });
  return { flows: hits.filter((hit) => hit.entry.kind === "flow"), parts: hits.filter((hit) => hit.entry.kind === "part") };
}
