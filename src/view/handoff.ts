// Handing a prompt to an agent: the places it can go, and what both views say of each. Nothing is
// ever sent: the Builder reads the prompt in the agent and sends it. The webview imports this
// file, so it has no Node.

// In the order the pop-up lists them.
export const handoffTargets = ["claudeTerm", "claudeExt", "codexTerm", "codexExt", "copy"] as const;
export type HandoffTarget = (typeof handoffTargets)[number];

// What the prompt is for: to map the app, write one Flow to write, ask about a Part, or fix the
// QA Steps that failed.
export type HandoffKind = "map" | "write" | "part" | "qa";

// Why a prompt cannot go to a target, with a link that helps when there is one.
export type Unavailable = { reason: string; link?: { label: string; url: string } };
export type UnavailableTargets = Partial<Record<HandoffTarget, Unavailable>>;

// What the Builder does next, once the prompt is there.
export function handedWords(kind: HandoffKind, target: HandoffTarget): string {
  return (kind === "part" ? question : request)[target];
}

const request: Record<HandoffTarget, string> = {
  claudeTerm: "Typed into Claude Code in the terminal: press Enter there to send it.",
  claudeExt: "Typed into the Claude Code sidebar: send it from there.",
  codexTerm: "Copied for Codex in the terminal: paste it there and press Enter.",
  codexExt: "Copied for the Codex sidebar: paste it there and send it.",
  copy: "Copied: paste it into your agent and send it.",
};

// A question about a Part is unfinished on purpose.
const question: Record<HandoffTarget, string> = {
  claudeTerm: "Started in Claude Code in the terminal: finish your question there, then press Enter.",
  claudeExt: "Started in the Claude Code sidebar: finish your question there, then send it.",
  codexTerm: "Copied for Codex in the terminal: paste it, finish your question, then press Enter.",
  codexExt: "Copied for the Codex sidebar: paste it, finish your question, then send it.",
  copy: "Copied: paste it into your agent, finish your question, then send it.",
};

// Why a target did not open, and what to do with the prompt, which is copied.
export function notOpenedWords(target: Exclude<HandoffTarget, "copy">, appRoot: string): string {
  return {
    claudeTerm: `Claude Code didn’t open in a terminal. The prompt is copied: run claude in ${appRoot} and paste it.`,
    claudeExt: "The Claude Code sidebar didn’t open. The prompt is copied: open Claude Code in VS Code and paste it.",
    codexTerm: `Revelio couldn’t open a terminal. The prompt is copied: open a terminal in ${appRoot}, run codex and paste it.`,
    codexExt: "The Codex sidebar didn’t open. The prompt is copied: open Codex from VS Code’s sidebar and paste it.",
  }[target];
}
