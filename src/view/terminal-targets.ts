// What the computer has to hand a prompt to an agent in a terminal, for both views.
import path from "node:path";
import { findClaude } from "./agent-sessions.js";
import { findCodex } from "./agent-targets.js";
import type { UnavailableTargets } from "./handoff.js";

export type TerminalTarget = "claudeTerm" | "codexTerm";

// The command each target runs, or undefined when Revelio can't find it.
export function terminalCommand(target: TerminalTarget, home: string): string | undefined {
  return target === "claudeTerm"
    ? findClaude(process.env, home, undefined)
    : findCodex(process.platform, process.env, home);
}

export const commandMissing: Record<TerminalTarget, NonNullable<UnavailableTargets[TerminalTarget]>> = {
  claudeTerm: {
    reason: "Revelio can’t find claude on this computer.",
    link: { label: "How to install it", url: "https://code.claude.com/docs/en/setup" },
  },
  codexTerm: {
    reason: "Revelio can’t find codex on this computer.",
    link: { label: "How to install it", url: "https://developers.openai.com/codex/cli" },
  },
};

export function unavailableTerminals(home: string): UnavailableTargets {
  const unavailable: UnavailableTargets = {};
  for (const target of ["claudeTerm", "codexTerm"] as const) {
    if (!terminalCommand(target, home)) unavailable[target] = commandMissing[target];
  }
  return unavailable;
}

// The folder as a terminal names it: from the home folder, where there is one.
export function fromHome(folder: string, home: string): string {
  const start = home + path.sep;
  return process.platform !== "win32" && folder.startsWith(start) ? `~/${folder.slice(start.length)}` : folder;
}
