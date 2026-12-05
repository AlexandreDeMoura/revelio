// The knowledge base as the web view and the VS Code extension's view receive it, read from
// `knowledge-base/` by `readKnowledgeBase`. Only types: the extension's webview, which runs in a
// browser, imports this file too.

export type Actor = { name: string; is: string };

export type FlowToWrite = { name: string; is: string };

export type Area = { name: string; is: string; flows_to_write?: Record<string, FlowToWrite> };

export type Anchor = { label: string; at: string; side: "screen" | "backend" };

// An Entity is a Part with `entity: true`, and only an Entity has `relations`.
export type Part = { name: string; is: string; entity?: true; relations?: string[]; anchors: Anchor[] };

export type Step = { id: string; does?: string; sees?: string; system?: string; parts?: string[] };

export type QaStep = { id?: string; do: string; expect: string };

export type ManualQaCheck = { setup: string[]; steps: QaStep[] };

export type Precondition =
  | string
  | { flow: string; so_that: string }
  | { flow_to_write: string; so_that: string };

// A Variant as its file holds it: only the Steps from where it diverges.
export type VariantFile = {
  id: string;
  name: string;
  diverges_at: string;
  when: string;
  outcome: string;
  steps: Step[];
  qa: ManualQaCheck;
};

// A Step of a Flow: of its main path, or of one of its Variants.
export type StepRef = { variant?: string; step: string };

// One thing a Flag cites: a Step field, quoted after the Ruling, or a Part. Without `flow`, the
// Step is one of the Flow the Flag is on.
export type Evidence =
  | (StepRef & { flow?: string; field: "does" | "sees" | "system"; note?: string })
  | { part: string; note?: string };

type Story = { title: string; text: string };

// A Flag, on the Flow whose file holds it. It gives one Case. Without `at`, it is about the whole
// Flow. With `two_contexts`, it gives a Two-context case.
// How bad a bug is: the Builder's in a Ruling, the mapper's guess on a Flag.
export type Severity = "low" | "medium" | "high";

export type Flag = {
  id: string;
  at?: StepRef;
  title: string;
  mapped_at: string;
  walkthrough: { steps: string[]; moment: string };
  two_contexts?: { behavior: string; a: Story; b: Story; conditions: string[] };
  why: string;
  // How bad the mapper expects the Builder to find it, if it is a bug. It decides the order of new Cases.
  severity?: Severity;
  evidence: Evidence[];
  drafts: { expected: string; intended: string; repro: { steps: string[]; observe: string } };
};

// A Flag that cannot be read, as a sentence names it, and what is wrong with it.
// Its `id`, when it has one.
export type UnreadableFlag = { flag: string; id?: string; wrong: string[] };

export type FlowFile = {
  name: string;
  area: string;
  actor: string;
  goal: string;
  trigger: string;
  outcome: string;
  preconditions?: Precondition[];
  steps: Step[];
  qa: ManualQaCheck;
  variants?: VariantFile[];
  flags?: Flag[];
};

// One way through a Flow, start to end: the main path or a Variant. A Variant's Steps start
// with those it shares with the main path, marked `shared`, and `divergesAt` is the index of
// the Step where it leaves.
export type Path = {
  id: string;
  name: string;
  outcome: string;
  steps: (Step & { shared?: true })[];
  qa: ManualQaCheck;
  when?: string;
  divergesAt?: number;
};

// A Flow as it is sent: its file, with the main path and the Variants made into `paths`. `flags`
// holds its well-formed Flags. `readFlags` (`flags.ts`) says which of them can be put to the Builder.
export type Flow = Omit<FlowFile, "outcome" | "steps" | "qa" | "variants"> & {
  paths: Path[];
  unreadableFlags?: UnreadableFlag[];
};

// Flows and Parts are keyed by id, their file name without `.yaml`.
export type KnowledgeBase = {
  repo: { name: string; root: string };
  actors: Record<string, Actor>;
  areas: Record<string, Area>;
  flows: Record<string, Flow | undefined>;
  parts: Record<string, Part | undefined>;
};

export type KnowledgeBaseRead = {
  knowledgeBase: KnowledgeBase;
  problems: { file: string; detail: string }[];
};
