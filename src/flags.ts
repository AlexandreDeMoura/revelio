// Flags, for whoever reads the knowledge base and for the Deterministic Check, so that both agree
// on which Flag is well formed and which of its references resolve. Nothing here reads a file: a
// page that runs in a browser can import it.
import type { Evidence, Flag, KnowledgeBase, Severity, StepRef, UnreadableFlag } from "./knowledge-base.js";

export type Fields = Record<string, unknown>;
export const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
export const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const isAbsent = (value: unknown) => value === undefined || value === null;

// The `flags` of a Flow file, each read alone: those well formed, with how a sentence names them,
// and those that are not. `ids` has the id of every one that has an id, well formed or not.
export function shapeFlags(listed: unknown): {
  flags: { name: string; flag: Flag }[];
  unreadable: UnreadableFlag[];
  ids: { name: string; id: string }[];
} {
  const flags: { name: string; flag: Flag }[] = [];
  const unreadable: UnreadableFlag[] = [];
  const ids: { name: string; id: string }[] = [];
  if (isAbsent(listed)) return { flags, unreadable, ids };
  if (!Array.isArray(listed)) return { flags, unreadable: [{ flag: "`flags`", wrong: ["is not a list"] }], ids };
  listed.forEach((value: unknown, index) => {
    if (!isFields(value)) return unreadable.push({ flag: `Flag ${index + 1}`, wrong: ["has no fields"] });
    const name = nameOf(value) ?? `Flag ${index + 1}`;
    if (isText(value.id)) ids.push({ name, id: value.id });
    const { flag, wrong } = shapeFlag(value);
    if (wrong.length) unreadable.push({ flag: name, ...(isText(value.id) ? { id: value.id } : {}), wrong });
    else flags.push({ name, flag });
  });
  return { flags, unreadable, ids };
}

function nameOf({ title, id }: { title?: unknown; id?: unknown }): string | undefined {
  return isText(title) ? `Flag "${title}"` : isText(id) ? `Flag "${id}"` : undefined;
}

// `flag` holds only the fields a Flag has, and is a Flag when nothing is wrong.
function shapeFlag(value: Fields): { flag: Flag; wrong: string[] } {
  const missing: string[] = [];
  const wrong: string[] = [];
  // `prefix` is where the fields are in the Flag, such as "drafts.".
  const text = (from: Fields, name: string, prefix = ""): string => {
    if (!isText(from[name])) missing.push(`\`${prefix}${name}\``);
    return from[name] as string;
  };
  const group = (from: Fields, name: string, prefix = ""): Fields | undefined => {
    const fields = from[name];
    if (isFields(fields)) return fields;
    missing.push(`\`${prefix}${name}\``);
    return undefined;
  };
  const sentences = (from: Fields, name: string, prefix: string, which = "sentences", least = 1, most = Infinity): string[] => {
    const list = from[name];
    if (!Array.isArray(list) || !list.every(isText) || list.length < least || list.length > most) {
      wrong.push(`has a \`${prefix}${name}\` that is not a list of ${which}`);
      return [];
    }
    return [...list];
  };
  // A field that may be left out. `what` names it in a sentence, with its article.
  const optional = <Name extends string>(from: Fields, name: Name, what: string): { [key in Name]?: string } => {
    if (isAbsent(from[name])) return {};
    if (!isText(from[name])) wrong.push(`has ${what} that is not text`);
    return { [name]: from[name] } as { [key in Name]?: string };
  };

  const readAt = () => {
    const at = isFields(value.at) ? value.at : {};
    if (!isAbsent(at.flow)) wrong.push("has an `at.flow`, and `at` names a Step of its own Flow");
    return { ...optional(at, "variant", "an `at.variant`"), step: text(at, "step", "at.") };
  };
  const readWalkthrough = () => {
    const from = group(value, "walkthrough");
    return from && {
      steps: sentences(from, "steps", "walkthrough.", "two to four sentences", 2, 4),
      moment: text(from, "moment", "walkthrough."),
    };
  };
  const readTwoContexts = () => {
    const from = group(value, "two_contexts");
    if (!from) return undefined;
    const story = (name: string) => {
      const fields = group(from, name, "two_contexts.");
      const prefix = `two_contexts.${name}.`;
      return fields && { title: text(fields, "title", prefix), text: text(fields, "text", prefix) };
    };
    return {
      behavior: text(from, "behavior", "two_contexts."),
      a: story("a"),
      b: story("b"),
      conditions: sentences(from, "conditions", "two_contexts."),
    };
  };
  const readEvidence = (): Evidence[] => {
    if (!Array.isArray(value.evidence)) {
      wrong.push("has an `evidence` that is not a list");
      return [];
    }
    if (!value.evidence.some((cited) => isFields(cited) && isText(cited.step))) wrong.push("quotes no Step field in its evidence");
    return value.evidence.map((cited: unknown, index): Evidence => {
      const which = `evidence ${index + 1}`;
      const from = isFields(cited) ? cited : {};
      const note = optional(from, "note", `a \`note\` in ${which}`);
      const namesStep = ["flow", "variant", "step", "field"].some((key) => !isAbsent(from[key]));
      if (namesStep && !isAbsent(from.part)) wrong.push(`names both a Step field and a Part in ${which}`);
      else if (!isText(from.step) && !isText(from.part)) wrong.push(`names neither a Step field nor a Part in ${which}`);
      else if (namesStep && !["does", "sees", "system"].includes(from.field as string)) {
        wrong.push(`names none of \`does\`, \`sees\`, \`system\` as the \`field\` of ${which}`);
      }
      if (!namesStep) return { part: from.part as string, ...note };
      return {
        ...optional(from, "flow", `a \`flow\` in ${which}`),
        ...optional(from, "variant", `a \`variant\` in ${which}`),
        step: from.step as string,
        field: from.field as "does" | "sees" | "system",
        ...note,
      };
    });
  };
  const readRepro = (drafts: Fields) => {
    const from = group(drafts, "repro", "drafts.");
    return from && { steps: sentences(from, "steps", "drafts.repro."), observe: text(from, "observe", "drafts.repro.") };
  };
  const readDrafts = () => {
    const from = group(value, "drafts");
    return from && {
      expected: text(from, "expected", "drafts."),
      intended: text(from, "intended", "drafts."),
      repro: readRepro(from),
    };
  };

  const readDay = () => {
    const day = text(value, "mapped_at");
    if (isText(day) && !isDay(day)) wrong.push("has a `mapped_at` that is not a day, like 2026-11-30");
    return day;
  };

  const readSeverity = () => {
    if (!isSeverity(value.severity)) wrong.push("has a `severity` that is not low, medium or high");
    return value.severity;
  };

  const flag = {
    id: text(value, "id"),
    ...(isAbsent(value.at) ? {} : { at: readAt() }),
    title: text(value, "title"),
    mapped_at: readDay(),
    walkthrough: readWalkthrough(),
    ...(isAbsent(value.two_contexts) ? {} : { two_contexts: readTwoContexts() }),
    why: text(value, "why"),
    ...(isAbsent(value.severity) ? {} : { severity: readSeverity() }),
    evidence: readEvidence(),
    drafts: readDrafts(),
  } as Flag;
  return { flag, wrong: [...(missing.length ? [`is missing ${missing.join(", ")}`] : []), ...wrong] };
}

export const isSeverity = (value: unknown): value is Severity => value === "low" || value === "medium" || value === "high";

function isDay(text: string): boolean {
  const date = new Date(`${text}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

type Steps = Fields[];
// The Steps a Flag can name in one Flow. A Variant has only its own, from where it diverges.
export type FlowSteps = { main: Steps; variants: Map<unknown, Steps> };
// What a Flag can name. Of a Flow whose file cannot be read, nothing can be said.
export type FlagTargets = {
  flow: (id: string) => FlowSteps | "unreadable" | undefined;
  part: (id: string) => boolean;
};

// The references of a Flag on the Flow `own` that do not resolve, each as a sentence names it.
// `usable` says whether the rest is enough for a Case: the Step it is on, when it names one, and
// at least one quote.
export function findMissing(flag: Flag, own: string, targets: FlagTargets): { missing: string[]; usable: boolean } {
  const missing = new Set<string>();
  const inFlow = (flow = own) => (flow === own ? "" : ` of the Flow "${flow}"`);
  const stepName = ({ flow, variant, step }: StepRef & { flow?: string }) =>
    `the Step "${step}" of ${variant === undefined ? "the main path" : `Variant "${variant}"`}${inFlow(flow)}`;
  const find = (ref: StepRef & { flow?: string }): Fields | undefined => {
    const { flow = own, variant } = ref;
    const steps = targets.flow(flow);
    if (steps === "unreadable") return undefined;
    const path = variant === undefined ? steps?.main : steps?.variants.get(variant);
    const step = path?.find(({ id }) => id === ref.step);
    if (!steps) missing.add(`the Flow "${flow}"`);
    else if (!path) missing.add(`the Variant "${variant}"${inFlow(flow)}`);
    else if (!step) missing.add(stepName(ref));
    return step;
  };

  const sourced = flag.at === undefined || find(flag.at) !== undefined;
  let quoted = false;
  for (const cited of flag.evidence) {
    if ("part" in cited) {
      if (!targets.part(cited.part)) missing.add(`the Part "${cited.part}"`);
      continue;
    }
    const step = find(cited);
    if (!step) continue;
    if (isText(step[cited.field])) quoted = true;
    else missing.add(`\`${cited.field}\` of ${stepName(cited)}`);
  }
  return { missing: [...missing], usable: sourced && quoted };
}

// The Flags of the knowledge base that can each give a Case, with their references that do not
// resolve, and those that cannot, each with the Flow it is on.
export function readFlags({ flows, parts }: Pick<KnowledgeBase, "flows" | "parts">): {
  readable: { flow: string; flag: Flag; missing: string[] }[];
  hidden: ({ flow: string } & UnreadableFlag)[];
} {
  const targets: FlagTargets = {
    flow: (id) => {
      const flow = Object.hasOwn(flows, id) ? flows[id] : undefined;
      if (!flow) return undefined;
      const [main, ...variants] = flow.paths;
      return {
        main: main?.steps ?? [],
        variants: new Map(variants.map(({ id, steps }) => [id, steps.filter((step) => !step.shared)])),
      };
    },
    part: (id) => Object.hasOwn(parts, id) && parts[id] !== undefined,
  };
  // A Case is known by its Flag's id. Flags that share one would share a Ruling, so none is shown.
  const times = new Map<string, number>();
  for (const flow of Object.values(flows)) {
    for (const { id } of flow?.flags ?? []) times.set(id, (times.get(id) ?? 0) + 1);
  }

  const readable: ReturnType<typeof readFlags>["readable"] = [];
  const hidden: ReturnType<typeof readFlags>["hidden"] = [];
  for (const [id, flow] of Object.entries(flows)) {
    for (const unreadable of flow?.unreadableFlags ?? []) hidden.push({ flow: id, ...unreadable });
    for (const flag of flow?.flags ?? []) {
      const { missing, usable } = findMissing(flag, id, targets);
      const wrong = [
        ...(times.get(flag.id)! > 1 ? [`has the id "${flag.id}", which another Flag has`] : []),
        ...(usable ? [] : missing.map((reference) => `names ${reference}, which is not there`)),
      ];
      if (wrong.length) hidden.push({ flow: id, flag: `Flag "${flag.title}"`, id: flag.id, wrong });
      else readable.push({ flow: id, flag, missing });
    }
  }
  return { readable, hidden };
}
