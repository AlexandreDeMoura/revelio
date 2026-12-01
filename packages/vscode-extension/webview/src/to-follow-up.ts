// What a Ruling leads to: the prompt it prepares, and what it would add to the Flow. The Builder
// reads and edits the prompt before it goes anywhere.
import type { Case, Ruling } from "../../../../src/case.js";
import { asCondition, placeOf } from "./to-cases";
import { checkCommand } from "./to-overview";

type TwoContexts = Case["two_contexts"];
type Split = Extract<Ruling, { kind: "split" }>;

// `judged` is the two situations as the Builder judged them.
export function followUpPrompt({ app, id, seen, ruling, judged }: {
  app: string;
  id: string;
  seen: Case;
  ruling: Ruling;
  judged?: TwoContexts;
}): string | undefined {
  switch (ruling.kind) {
    case "bug": return fixPlan(app, id, seen, ruling.severity, judged);
    case "intended": return recordIntended(id, seen, judged);
    case "split": return recordSplit(id, seen, ruling, judged);
    case "repro": return undefined;
  }
}

function fixPlan(app: string, id: string, seen: Case, severity: string, judged: TwoContexts): string {
  const step = stepOf(seen.source);
  return paragraphs(
    "Prepare a fix plan. Don’t change the code yet.",
    `In ${app}, the Flow "${seen.source.flowName}"${step && `, ${step},`} has a behaviour I ruled a Bug, of ${severity} severity.`,
    `How you get there:\n${walkthrough(seen)}`,
    judged && `${judged.behavior} It’s a defect in both situations:\n${situations(judged)}`,
    `What it should do instead: ${seen.drafts.expected}`,
    `What the Knowledge base says:\n${evidence(seen)}`,
    `Plan what to change, how to test it, and how to update the Flow once it’s fixed. Its Flag ${id} goes away with the fix.`,
  );
}

function recordIntended(id: string, seen: Case, judged: TwoContexts): string {
  const step = stepOf(seen.source) || "find the Step where the Actor first meets it, and";
  return paragraphs(
    "Record an intended behaviour in the Knowledge base. Change only the Flow, not the code.",
    `In the Flow "${seen.source.flowName}", ${step}${seen.source.step === undefined ? "" : ","} add to the field where it fits best:\n"${seen.drafts.intended}"`,
    `I ruled it Intended: it does this on purpose. How you get there:\n${walkthrough(seen)}`,
    judged && `It’s on purpose in both situations:\n${situations(judged)}`,
    `Keep the rest of the Step as it is. The decision is made, so remove the Flag ${id} from the Flow. Run ${checkCommand} after the edit.`,
  );
}

function recordSplit(id: string, seen: Case, ruling: Split, judged: TwoContexts): string {
  const step = stepOf(seen.source);
  const said = { fine: "fine here", defect: "a defect here" };
  return paragraphs(
    "Record a condition in the Knowledge base. Change only the Flow, not the code.",
    `In the Flow "${seen.source.flowName}",${step && ` ${step},`} the behaviour: ${judged?.behavior ?? seen.walkthrough.moment}`,
    `How you get there:\n${walkthrough(seen)}`,
    judged && `I judged it in two situations:\n${(["a", "b"] as const).map((story) => `- ${judged[story].title}: ${said[ruling[story]]}. ${judged[story].text}`).join("\n")}`,
    `It’s a defect when ${asCondition(ruling.condition)}. Otherwise it’s on purpose.`,
    `Add to ${step ? "the field where it fits best" : "the Step where the Actor first meets it"}, in one or two sentences, that it is on purpose and why, when it’s a defect${judged ? ", and both situations" : ""}. The mapper’s draft, without the condition:\n"${seen.drafts.intended}"`,
    `Keep the rest of the Step as it is, and keep the Flag ${id}: the defect is still there. Run ${checkCommand} after the edit.`,
  );
}

// What recording the Ruling would add, and where. Nothing for a Ruling with nothing to record.
export function addition(seen: Case, ruling: Ruling, judged?: TwoContexts): { where: string; text: string } | undefined {
  if (ruling.kind !== "intended" && ruling.kind !== "split") return undefined;
  const { flowName, variantName, step } = seen.source;
  const where = [flowName, variantName, step !== undefined && `Step ${step}`].filter(Boolean).join(" › ");
  if (ruling.kind === "intended") return { where, text: seen.drafts.intended };
  const sides = judged && `: fine in “${judged[fineStory(ruling)].title}”, a defect in “${judged[defectStory(ruling)].title}”`;
  return { where, text: `It’s a defect when ${asCondition(ruling.condition)}${sides ?? ""}.` };
}

export const fineStory = ({ a }: Split) => (a === "fine" ? "a" : "b");
export const defectStory = ({ a }: Split) => (a === "fine" ? "b" : "a");

function stepOf({ variantName, step }: Case["source"]): string {
  if (step === undefined) return "";
  return `${variantName === undefined ? "" : `the Variant "${variantName}", `}Step "${step}"`;
}

const paragraphs = (...all: (string | undefined)[]) => all.filter((one) => one !== undefined).join("\n\n");
const walkthrough = ({ walkthrough: { steps, moment } }: Case) => [...steps.map((step, i) => `${i + 1}. ${step}`), `Then: ${moment}`].join("\n");
const situations = ({ a, b }: NonNullable<TwoContexts>) => [a, b].map(({ title, text }) => `- ${title}. ${text}`).join("\n");

function evidence({ quotes, parts }: Case): string {
  const note = (text: string | undefined) => (text ? ` (${text})` : "");
  return [
    ...quotes.map((quote) => `- ${placeOf(quote)}, ${quote.field}: "${quote.quote}"${note(quote.note)}`),
    ...parts.map((part) => `- Part "${part.name}"${part.anchors.length ? `: ${part.anchors.map(({ at }) => at).join(", ")}` : ""}${note(part.note)}`),
  ].join("\n");
}
