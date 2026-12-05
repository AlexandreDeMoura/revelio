// Turns the knowledge base and the Casebook into the Cases the Builder judges: the current ones,
// which of them are new, what a Section takes, and the words for a Ruling and for a day.
import type { Case, Casebook, CasebookEntry, CaseStep, Ruling } from "../../../../src/case.js";
import { readFlags } from "../../../../src/flags.js";
import type { Flag, StepRef } from "../../../../src/knowledge-base.js";
import type { KnowledgeBase } from "../../src/messages";
import { flowOrder } from "./to-flow";

// `id` is its Flag's.
export type CurrentCase = { id: string; seen: Case };
// A Flag that gives no Case, or a Flow file, and why. `flow` is there when its file can be opened.
export type Unreadable = { file: string; detail: string; flow?: string; id?: string };

// The Cases of the knowledge base, in the order of the Flows on the Overview, then of the Flags in
// the file, and the Flags that give none.
export function currentCases(kb: KnowledgeBase): { cases: CurrentCase[]; unreadable: Unreadable[] } {
  const { readable, hidden } = readFlags(kb);
  const order = new Map(flowOrder(kb).map((id, i) => [id, i]));
  const at = (flow: string) => order.get(flow) ?? order.size;
  return {
    cases: readable
      .sort((a, b) => at(a.flow) - at(b.flow))
      .map(({ flow, flag, missing }) => ({ id: flag.id, seen: toCase(kb, flow, flag, missing) })),
    unreadable: hidden
      .sort((a, b) => at(a.flow) - at(b.flow))
      .map(({ flow, flag, id, wrong }) => ({ flow, id, file: `knowledge-base/flows/${flow}.yaml`, detail: `${flag} ${wrong.join(", ")}.` })),
  };
}

function toCase(kb: KnowledgeBase, own: string, flag: Flag, missing: string[]): Case {
  const pathOf = (flow: string, variant: string | undefined) => {
    const [main, ...variants] = kb.flows[flow]?.paths ?? [];
    return variant === undefined ? main : variants.find(({ id }) => id === variant);
  };
  const place = (flow: string, { variant, step }: StepRef): CaseStep => ({
    flow,
    flowName: kb.flows[flow]?.name ?? flow,
    ...(variant !== undefined && { variant, variantName: pathOf(flow, variant)?.name ?? variant }),
    step,
  });
  const { title, mapped_at, walkthrough, two_contexts, why, severity, drafts } = flag;
  return {
    title,
    mapped_at,
    walkthrough,
    ...(two_contexts && { two_contexts }),
    why,
    ...(severity && { severity }),
    drafts,
    source: flag.at ? place(own, flag.at) : { flow: own, flowName: kb.flows[own]?.name ?? own },
    quotes: flag.evidence.flatMap((cited) => {
      if ("part" in cited) return [];
      const flow = cited.flow ?? own;
      const quote = pathOf(flow, cited.variant)?.steps.find((step) => step.id === cited.step && !step.shared)?.[cited.field];
      return quote?.trim() ? [{ ...place(flow, cited), field: cited.field, quote, ...(cited.note !== undefined && { note: cited.note }) }] : [];
    }),
    parts: flag.evidence.flatMap((cited) => {
      const part = "part" in cited && Object.hasOwn(kb.parts, cited.part) ? kb.parts[cited.part] : undefined;
      if (!part || !("part" in cited)) return [];
      return [{ id: cited.part, name: part.name, is: part.is, anchors: part.anchors, ...(cited.note !== undefined && { note: cited.note }) }];
    }),
    missing,
  };
}

// The entry of a Case. An id can be a name every object has.
export function entryOf(casebook: Casebook, id: string): CasebookEntry | undefined {
  return Object.hasOwn(casebook, id) ? casebook[id] : undefined;
}

// The Cases the Casebook does not hold yet: those the mapper expects to be high first, low last,
// and a Flag without a severity with the medium ones. The sort keeps the order of the Overview.
export function newCases(cases: CurrentCase[], casebook: Casebook): CurrentCase[] {
  const rank = ({ seen }: CurrentCase) => (seen.severity === "high" ? 0 : seen.severity === "low" ? 2 : 1);
  return cases.filter(({ id }) => !entryOf(casebook, id)).sort((a, b) => rank(a) - rank(b));
}

// The new Cases that ask for the Builder's attention: all but those the mapper expects to be low.
export const pressing = (fresh: CurrentCase[]): number => fresh.filter(({ seen }) => seen.severity !== "low").length;

const SECTION_LENGTH = 3;

// The Cases of the next Section. A second Two-context case waits for the one after.
export function takeSection(fresh: CurrentCase[]): CurrentCase[] {
  const taken: CurrentCase[] = [];
  let twoContexts = false;
  for (const next of fresh) {
    if (taken.length === SECTION_LENGTH) break;
    if (next.seen.two_contexts) {
      if (twoContexts) continue;
      twoContexts = true;
    }
    taken.push(next);
  }
  return taken;
}

// The Builder can still find a Case in the Casebook when it is not current. "unreadable": its Flag
// or its Flow's file cannot be read now, so nothing says that it is gone.
export type Currency = "current" | "unreadable" | "gone";

export function currency(id: string, seen: Case, cases: CurrentCase[], unreadable: Unreadable[]): Currency {
  if (cases.some((current) => current.id === id)) return "current";
  const mayBe = (bad: Unreadable) => bad.id === id || (bad.id === undefined && bad.file === `knowledge-base/flows/${seen.source.flow}.yaml`) || bad.file === "knowledge-base/flows";
  return unreadable.some(mayBe) ? "unreadable" : "gone";
}

const severities = { low: "Low", medium: "Medium", high: "High" };

export function rulingLabel(ruling: Ruling): string {
  switch (ruling.kind) {
    case "bug": return `Bug · ${severities[ruling.severity]}`;
    case "intended": return "Intended";
    case "repro": return "Need reproduction";
    case "split": return `Split · a defect when ${ruling.condition}`;
  }
}

// A condition goes after "It’s a defect when", so it ends without a full stop.
export const asCondition = (text: string) => text.trim().replace(/\.$/, "");

// Where a Step is, as a page or a prompt names it.
export const placeOf = ({ flowName, variantName, step }: CaseStep) => [flowName, variantName, step].filter((name) => name !== undefined).join(" › ");

// "today", "12 Nov", or "12 Nov 2025" in another year. A day alone, such as 2026-11-30, is the Builder's own day.
export function day(date: string, now: number): string {
  const when = new Date(/^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T00:00` : date);
  const today = new Date(now);
  if (when.toDateString() === today.toDateString()) return "today";
  const sameYear = when.getFullYear() === today.getFullYear();
  return when.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(!sameYear && { year: "numeric" }) });
}

// The same for a moment, "just now" within its first minute.
export function moment(date: string, now: number): string {
  return now - Date.parse(date) < 60_000 ? "just now" : day(date, now);
}
