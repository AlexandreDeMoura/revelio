import { stringify } from "yaml";
import { flow } from "./host-repo.js";

// A Flag that breaks no rule, on the Step `decide` of `flow`.
export const flag = {
  id: "8eef62d6-c009-4af6-9a46-90167fb118e9",
  at: { step: "decide" },
  title: "The tool runs at once",
  mapped_at: "2026-11-30",
  walkthrough: {
    steps: ["Ask the agent to run a tool that needs approval.", "Click Approve."],
    moment: "The tool runs without a way to stop it.",
  },
  why: "One click runs a tool that may not be undone.",
  evidence: [{ step: "decide", field: "does", note: "The click." }, { part: "tool-approval" }],
  drafts: {
    expected: "Let the Member stop the tool for a few seconds.",
    intended: "Approve runs the tool immediately so the agent does not wait.",
    repro: { steps: ["Open a thread.", "Approve a tool."], observe: "The tool runs without a way to stop it." },
  },
};

export const twoContexts = {
  behavior: "The tool runs at once.",
  a: { title: "A search", text: "The Member approves a search." },
  b: { title: "A payment", text: "The Member approves a payment." },
  conditions: ["The tool spends money."],
};

// `flow` with these Flags. A Flag can be anything, since an agent writes them.
export const flowWith = (...flags: unknown[]): string => flow + stringify({ flags });
