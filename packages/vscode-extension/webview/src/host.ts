// The extension, as the webview talks to it. The page receives a Host, so tests can stand in for VS Code.
import { useEffect, useState } from "react";
import type { HandoffTarget, ViewKind } from "../../../../src/view/handoff.js";
import type { ExtensionMessage, WebviewMessage } from "../../src/messages";

// The position in a browser link to a Flow.
export type FlowPosition = {
  path?: string;
  tab?: "read" | "check";
  step?: number;
  part?: string;
  qa?: number;
};

// "cases" is Bug or Feature?, "casebook" its Casebook, and "case" a Case opened from it, by its
// Flag's id. Only VS Code has them.
export type Page =
  | { name: "overview" }
  | { name: "changes" }
  | { name: "cases" }
  | { name: "casebook" }
  | { name: "case"; flag: string }
  | ({ name: "flow"; flow: string } & FlowPosition);

export type Host = {
  post(message: WebviewMessage): void;
  // The view this is. VS Code when it does not say.
  view?: ViewKind;
  // Calls `listener` with every message from the extension, until the returned function is called.
  onMessage(listener: (message: ExtensionMessage) => void): () => void;
  // The page the view showed, kept by VS Code while the view is hidden or reloaded.
  savedPage(): Page;
  savePage(page: Page): void;
  // Browsers can reopen a link or navigate within the current history entry.
  onNavigate?(listener: (page: Page) => void): () => void;
  savePosition?(flow: string, position: FlowPosition): void;
};

// As VS Code keeps it. A view that showed the Overview keeps neither.
type SavedState = { flow?: string; changes?: true; cases?: true; casebook?: true; flag?: string };

// Given to the webview by VS Code. It can be called only once per page.
declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
  getState(): SavedState | undefined;
  setState(state: SavedState): void;
};

export function vscodeHost(): Host {
  const vscode = acquireVsCodeApi();
  return {
    post: (message) => vscode.postMessage(message),
    onMessage: (listener) => {
      const receive = (event: MessageEvent<ExtensionMessage>) => listener(event.data);
      window.addEventListener("message", receive);
      return () => window.removeEventListener("message", receive);
    },
    savedPage: () => {
      const state = vscode.getState();
      if (state?.flow !== undefined) return { name: "flow", flow: state.flow };
      if (state?.flag !== undefined) return { name: "case", flag: state.flag };
      if (state?.casebook) return { name: "casebook" };
      if (state?.cases) return { name: "cases" };
      return state?.changes ? { name: "changes" } : { name: "overview" };
    },
    savePage: (page) => vscode.setState(saved(page)),
  };
}

function saved(page: Page): SavedState {
  switch (page.name) {
    case "overview": return {};
    case "flow": return { flow: page.flow };
    case "case": return { flag: page.flag };
    default: return { [page.name]: true };
  }
}

// Where a prompt went: the target the Builder chose, or true when the view cannot tell which.
// False when they cancelled.
export type Handed = HandoffTarget | boolean;
export type Handoff = void | Promise<Handed>;
export function whenHanded(result: Handoff, done: (to: Exclude<Handed, false>) => void) {
  if (result) void result.then((to) => { if (to !== false) done(to); });
  else done(true);
}

// How long a page says where a prompt went, in ms, before it offers the button again.
export const HANDED_SHOWN_MS = 6_000;

// Where the Builder has just handed a prompt. False again after a few seconds, so that they can hand
// it over once more, or as soon as the agent works.
export function useHanded(working: boolean): [Handed, (to: Handed) => void] {
  const [handed, setHanded] = useState<Handed>(false);
  useEffect(() => {
    if (working) setHanded(false);
  }, [working]);
  useEffect(() => {
    if (handed === false) return;
    const shown = setTimeout(() => setHanded(false), HANDED_SHOWN_MS);
    return () => clearTimeout(shown);
  }, [handed]);
  return [handed, setHanded];
}
