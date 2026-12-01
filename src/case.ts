// A Case as the Builder judges it, and the Casebook that keeps it. Only types: the extension's
// webview, which runs in a browser, imports this file too.
import type { Flag, Part, StepRef } from "./knowledge-base.js";

// A Step of a Flow, with the names to show for it.
export type CaseStep = StepRef & { flow: string; flowName: string; variantName?: string };

// A Step field the Flag cites, as the Flow said it.
export type CaseQuote = CaseStep & { field: "does" | "sees" | "system"; quote: string; note?: string };

// Everything the Builder sees of a Case, with the names and the words the Knowledge base had. The
// Casebook keeps it whole, so that it still reads once the app or the Flag has changed.
export type Case = Pick<Flag, "title" | "mapped_at" | "walkthrough" | "two_contexts" | "why" | "drafts"> & {
  // The Flow the Flag is on, and the Step when it names one.
  source: { flow: string; flowName: string; variant?: string; variantName?: string; step?: string };
  quotes: CaseQuote[];
  parts: (Part & { id: string; note?: string })[];
  // What the Flag cites that was not there, each as a sentence names it.
  missing: string[];
};

export type Severity = "low" | "medium" | "high";
export type Judgment = "fine" | "defect";

// A split holds what the Builder judged in each situation of a Two-context case.
export type Ruling =
  | { kind: "bug"; severity: Severity }
  | { kind: "intended" }
  | { kind: "repro" }
  | { kind: "split"; a: Judgment; b: Judgment; condition: string };

// A Case in the Casebook. With no Ruling it is an Undecided Case. `date` is when it was ruled or put aside.
export type CasebookEntry = { seen: Case; date: string; ruling?: Ruling };

// Its Cases, by the id of their Flag.
export type Casebook = Record<string, CasebookEntry>;

export type CasebookState =
  | { kind: "kept"; cases: Casebook }
  // The file is there and cannot be read. It is never written over.
  | { kind: "unreadable"; file: string; detail: string }
  // Outside a git repo, or in one with no commit.
  | { kind: "nowhere" };
