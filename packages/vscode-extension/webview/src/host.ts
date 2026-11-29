// The extension, as the webview talks to it. The page receives a Host, so tests can stand in for VS Code.
import type { ExtensionMessage, WebviewMessage } from "../../src/messages";

// The page the view shows: the Overview, Changes, or the Flow page of one Flow.
export type Page = { name: "overview" } | { name: "changes" } | { name: "flow"; flow: string };

export type Host = {
  post(message: WebviewMessage): void;
  // Calls `listener` with every message from the extension, until the returned function is called.
  onMessage(listener: (message: ExtensionMessage) => void): () => void;
  // The page the view showed, kept by VS Code while the view is hidden or reloaded.
  savedPage(): Page;
  savePage(page: Page): void;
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
