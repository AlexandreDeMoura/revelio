import type { Case, CasebookEntry } from "../case.js";

// The Case the Flag of `flags.ts` gives, on the Flow of `host-repo.ts`.
export const aCase: Case = {
  title: "The tool runs at once",
  mapped_at: "2026-11-30",
  source: { flow: "approve-a-tool-call", flowName: "Approve a tool call", step: "decide" },
  walkthrough: { steps: ["Ask the agent to run a tool that needs approval.", "Click Approve."], moment: "The tool runs without a way to stop it." },
  why: "One click runs a tool that may not be undone.",
  quotes: [{ flow: "approve-a-tool-call", flowName: "Approve a tool call", step: "decide", field: "does", quote: "Clicks Approve.", note: "The click." }],
  parts: [{ id: "tool-approval", name: "Tool approval", is: "Stops the agent.", anchors: [{ label: "The tool step", at: "web/src/tool-step.tsx#ToolStep", side: "screen" }] }],
  missing: [],
  drafts: {
    expected: "Let the Member stop the tool for a few seconds.",
    intended: "Approve runs the tool immediately, on purpose, so the agent does not wait.",
    repro: { steps: ["Open a thread.", "Approve a tool."], observe: "The tool runs without a way to stop it." },
  },
};

export const caseEntry: CasebookEntry = { seen: aCase, date: "2026-12-01T09:00:00.000Z" };
