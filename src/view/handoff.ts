// Handing a prompt to an agent: the places it can go, and what both views say of each. Nothing is
// ever sent: the Builder reads the prompt in the agent and sends it. The webview imports this
// file, so it has no Node.

// In the order the pop-up lists them in VS Code.
export const handoffTargets = ["claudeTerm", "claudeExt", "codexTerm", "codexExt", "copy"] as const;
export type HandoffTarget = (typeof handoffTargets)[number];

// What the prompt is for: to map the app, write one Flow to write, ask about a Part, fix the QA
// Steps that failed, plan the fix of a Case ruled a Bug, or record a Ruling in its Flow.
export type HandoffKind = "map" | "write" | "part" | "qa" | "plan" | "record";

// The view that hands the prompt over, and the places it offers. The browser offers no VS Code extension.
export type ViewKind = "vscode" | "browser";
export const targetsIn: Record<ViewKind, readonly HandoffTarget[]> = {
  vscode: handoffTargets,
  browser: ["claudeTerm", "codexTerm", "copy"],
};

// Why a prompt cannot go to a target, with a link that helps when there is one.
export type Unavailable = { reason: string; link?: { label: string; url: string } };
export type UnavailableTargets = Partial<Record<HandoffTarget, Unavailable>>;

// How a handoff went. `opened` is null when there was nothing to open: the Builder only wanted the
// prompt copied, or it could not be copied for an agent that gets it only through the clipboard.
// `app` is the app's folder, for the Builder to read. `why` says why it did not open, when the view
// was told.
export type HandoffOutcome = { opened: boolean | null; copied: boolean; app: string; why?: string };

// Where the prompt is, in a few words, once the pop-up is closed.
export const handedWords: Record<HandoffTarget, string> = {
  claudeTerm: "Typed into Claude Code in the terminal: press Enter there to send it.",
  claudeExt: "Typed into the Claude Code sidebar: send it from there.",
  codexTerm: "Copied for Codex in the terminal: paste it there and press Enter.",
  codexExt: "Copied for the Codex sidebar: paste it there and send it.",
  copy: "Copied: paste it into your agent and send it.",
};

// The same, when the prompt maps an app with nothing mapped yet.
export const handedToMapWords: Record<HandoffTarget, string> = {
  claudeTerm: "Typed into Claude Code in the terminal: press Enter there to start mapping.",
  claudeExt: "Typed into the Claude Code sidebar: send it from there to start mapping.",
  codexTerm: "Copied for Codex in the terminal: paste it there and press Enter to start mapping.",
  codexExt: "Copied for the Codex sidebar: paste it there and send it to start mapping.",
  copy: "Copied: paste it into your agent and send it to start mapping.",
};

// The agent at each target and where the Builder talks with it. None for a prompt they paste themselves.
export const agentAt: Partial<Record<HandoffTarget, { agent: "Claude Code" | "Codex"; where: string; inIt: string }>> = {
  claudeTerm: { agent: "Claude Code", where: "Claude Code, in the terminal", inIt: "in the terminal" },
  claudeExt: { agent: "Claude Code", where: "the Claude Code sidebar", inIt: "in its sidebar" },
  codexTerm: { agent: "Codex", where: "Codex, in the terminal", inIt: "in the terminal" },
  codexExt: { agent: "Codex", where: "the Codex sidebar", inIt: "in its sidebar" },
};

// What the pop-up says after the handoff. Done: what the Builder does next, in order, and what to
// do if nothing opened. Failed: why, and what to do with the prompt.
export type AfterHandoff =
  | { done: true; target: HandoffTarget; title: string; subtitle: string; steps: string[]; fallback?: string }
  | { done: false; title: string; subtitle: string; how: string };

export function afterHandoff(kind: HandoffKind, target: HandoffTarget, outcome: HandoffOutcome, view: ViewKind): AfterHandoff {
  const { opened, copied, app, why } = outcome;
  if (opened === false && target !== "copy") {
    const { subtitle, ...rest } = notOpened(target, app, copied);
    return { done: false, ...rest, subtitle: why ?? subtitle };
  }
  if (!opened && !copied) {
    return {
      done: false,
      title: "Revelio couldn’t copy the prompt",
      subtitle: `${view === "browser" ? "The browser" : "VS Code"} didn’t allow the clipboard.`,
      how: "Select the prompt below and copy it yourself.",
    };
  }
  const went = opened ? target : "copy";
  const { title, steps, fallback } = whatNext(went, readIt[kind], app, view);
  return {
    done: true,
    target: went,
    title,
    subtitle: kind === "part" ? "Nothing is sent: your question isn’t finished yet." : "Nothing is sent until you send it.",
    steps,
    fallback: copied ? fallback : notCopied[went],
  };
}

// Codex gets the prompt only through the clipboard; Claude Code has it typed in.
const select = "select it below and copy it yourself.";
const notCopied: Record<HandoffTarget, string> = {
  claudeTerm: `Revelio couldn’t copy the prompt. If nothing opened, ${select}`,
  claudeExt: `Revelio couldn’t copy the prompt. If nothing opened, ${select}`,
  codexTerm: `Revelio couldn’t copy the prompt: ${select}`,
  codexExt: `Revelio couldn’t copy the prompt: ${select}`,
  copy: `Revelio couldn’t copy the prompt: ${select}`,
};

// What the Builder does with the prompt before sending it.
const readIt: Record<HandoffKind, string> = {
  map: "Read the prompt.",
  write: "Read the prompt.",
  part: "Write your question at the end of the prompt.",
  qa: "Read the prompt: it has what you did, expected and saw.",
  plan: "Read the prompt: it asks for a plan, and no change to the code.",
  record: "Read the prompt: it has the words to record in the Flow.",
};

function whatNext(
  target: HandoffTarget,
  read: string,
  app: string,
  view: ViewKind,
): { title: string; steps: string[]; fallback?: string } {
  const browser = view === "browser";
  switch (target) {
    case "claudeTerm":
      return {
        title: browser ? "Claude Code is open in a new terminal window" : "Claude Code is open in a terminal",
        steps: [
          `Go to the ${browser ? "new terminal window" : "“Claude Code” terminal"}. The prompt is typed in.`,
          read,
          "Press Enter there to send it.",
        ],
        fallback: `Nothing opened? The prompt is copied too: run claude in ${app} and paste it.`,
      };
    case "claudeExt":
      return {
        title: "Claude Code is open in the sidebar",
        steps: ["Go to the Claude Code sidebar. The prompt is typed in.", read, "Send it from the sidebar."],
        fallback: "Nothing opened? The prompt is copied too: open Claude Code in VS Code and paste it.",
      };
    case "codexTerm":
      return {
        title: "Codex is starting in a terminal",
        steps: [
          `Go to the ${browser ? "new terminal window" : "“Codex” terminal"} and wait for Codex’s box.`,
          "Paste the prompt. Its line breaks stay as they are: nothing is sent yet.",
          read,
          "Press Enter to send it.",
        ],
        fallback: `No terminal? The prompt is copied: run codex in ${app} and paste it.`,
      };
    case "codexExt":
      return {
        title: "The Codex sidebar is open",
        steps: ["Click in Codex’s box in the sidebar.", "Paste the prompt.", read, "Send it from Codex."],
        fallback: "No sidebar? Run “Codex: Open Codex Sidebar” from the Command Palette, then paste.",
      };
    case "copy":
      return { title: "The prompt is copied", steps: ["Go to your agent.", "Paste the prompt.", read, "Send it."] };
  }
}

function notOpened(target: Exclude<HandoffTarget, "copy">, app: string, copied: boolean): { title: string; subtitle: string; how: string } {
  const { paste, ...said } = {
    claudeTerm: {
      title: "Claude Code didn’t open",
      subtitle: "VS Code couldn’t start claude.",
      paste: `run claude in ${app} and paste it.`,
    },
    claudeExt: {
      title: "Claude Code didn’t open in VS Code",
      subtitle: "VS Code couldn’t open its sidebar.",
      paste: "open Claude Code in VS Code and paste it.",
    },
    codexTerm: {
      title: "Revelio couldn’t open a terminal",
      subtitle: "VS Code couldn’t start codex.",
      paste: `open a terminal in ${app}, run codex and paste it.`,
    },
    codexExt: {
      title: "The Codex sidebar didn’t open",
      subtitle: "VS Code couldn’t open it.",
      paste: "open Codex from VS Code’s sidebar and paste it.",
    },
  }[target];
  return {
    ...said,
    how: copied ? `The prompt is copied: ${paste}` : "Revelio couldn’t copy the prompt either. Select it below and copy it yourself.",
  };
}
