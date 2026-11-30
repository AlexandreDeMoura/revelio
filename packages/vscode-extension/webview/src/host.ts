// The extension, as the webview talks to it. The page receives a Host, so tests can stand in for VS Code.
import type { HandoffTarget } from "../../../../src/view/handoff.js";
import type { ExtensionMessage, WebviewMessage } from "../../src/messages";

// The position in a browser link to a Flow.
export type FlowPosition = {
  path?: string;
  tab?: "read" | "check";
  step?: number;
  part?: string;
  qa?: number;
};

export type Page = { name: "overview" } | { name: "changes" } | ({ name: "flow"; flow: string } & FlowPosition);

export type Host = {
  post(message: WebviewMessage): void;
  // The browser has its own dialog to choose where the prepared prompt goes. Without it, the page
  // opens the pop-up of `handoff-dialog.tsx`.
  askAgent?(prompt: string): Promise<boolean>;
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
type SavedState = { flow?: string; changes?: true };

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
      return state?.changes ? { name: "changes" } : { name: "overview" };
    },
    savePage: (page) =>
      vscode.setState(page.name === "flow" ? { flow: page.flow } : page.name === "changes" ? { changes: true } : {}),
  };
}

// Where a prompt went: the target the Builder chose, or true when the view cannot tell which.
// False when they cancelled.
export type Handed = HandoffTarget | boolean;
export type Handoff = void | Promise<Handed>;
export function whenHanded(result: Handoff, done: (to: Exclude<Handed, false>) => void) {
  if (result) void result.then((to) => { if (to !== false) done(to); });
  else done(true);
}
