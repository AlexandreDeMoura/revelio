import { codexPrompt } from "../../../../src/view/agent-prompt.js";
import type { ExtensionMessage, WebviewMessage } from "../../src/messages";
import { pageFromUrl, pageUrl } from "./browser-route";
import type { Host } from "./host";

export type BrowserDetail = {
  title: string;
  text: string;
  line?: number;
  warning?: string;
  links?: { url: string; label: string }[];
  copy?: boolean;
  onHandoff?: (accepted: boolean) => void;
};

type Snapshot = { messages: ExtensionMessage[]; changesKey: string };
type Source = { file: string; absolute: string; text: string; line: number; warning?: string };
type QaWrite = Extract<WebviewMessage, { type: "recordQaResult" | "noteQaResult" | "resetQaResults" }>;

async function request<T>(url: string, data?: unknown): Promise<T> {
  const response = await fetch(url, data === undefined ? {} : {
    method: "POST", headers: { "content-type": "application/json", prefer: "return=minimal" }, body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? response.statusText);
  return result;
}

const why = (error: unknown) => error instanceof Error ? error.message : String(error);

export function browserHost(detail: (view: BrowserDetail) => void): Host {
  let listener: ((message: ExtensionMessage) => void) | undefined;
  const previous = new Map<string, string>();
  let receivedChanges: string | undefined;
  let loadingChanges = false;
  let qaWrites = 0;
  let qaRevision = 0;
  let writes = Promise.resolve();
  let reading = false;
  let retry = false;
  let root = "";

  function deliver(message: ExtensionMessage) {
    if (!listener) return;
    const json = JSON.stringify(message);
    if (previous.get(message.type) === json) return;
    previous.set(message.type, json);
    listener(message);
  }

  async function changes(key: string) {
    if (loadingChanges || receivedChanges === key) return;
    loadingChanges = true;
    try {
      deliver(await request<Extract<ExtensionMessage, { type: "changes" }>>("/api/changes"));
      receivedChanges = key;
    } catch {
      // The next poll retries. The other pages can still show the Knowledge base.
    } finally {
      loadingChanges = false;
    }
  }

  async function refresh() {
    if (!listener || document.hidden) return;
    if (reading) { retry = true; return; }
    reading = true;
    const revision = qaRevision;
    try {
      const snapshot = await request<Snapshot>("/api/view");
      previous.delete("error");
      for (const message of snapshot.messages) {
        // A response that predates an optimistic QA write must never undo it.
        if (message.type === "qaResults" && (qaWrites || revision !== qaRevision)) continue;
        if (message.type === "knowledgeBase") root = message.knowledgeBase.repo.root;
        deliver(message);
      }
      void changes(snapshot.changesKey);
    } catch (error) {
      previous.delete("knowledgeBase");
      deliver({ type: "error", message: why(error) });
    } finally {
      reading = false;
      if (retry) { retry = false; void refresh(); }
    }
  }

  function write(message: QaWrite) {
    const endpoint = { recordQaResult: "result", noteQaResult: "note", resetQaResults: "result-reset" }[message.type];
    qaRevision++;
    qaWrites++;
    writes = writes.then(async () => {
      try {
        await request("/api/" + endpoint, message);
      } catch (error) {
        detail({ title: "Could not save the QA Result", text: why(error) });
      } finally {
        qaWrites--;
        previous.delete("qaResults");
        if (!qaWrites) void refresh();
      }
    });
  }

  async function action(message: Exclude<WebviewMessage, QaWrite | { type: "ready" }>) {
    switch (message.type) {
      case "openAnchor":
      case "openFlowFile": {
        const query = message.type === "openAnchor" ? new URLSearchParams({ at: message.at }) : new URLSearchParams({ flow: message.flow });
        const source = await request<Source>("/api/source?" + query);
        const file = source.absolute.replaceAll("\\", "/").split("/").map(encodeURIComponent).join("/");
        detail({ title: source.file, text: source.text, line: source.line, warning: source.warning,
          links: [{ url: `vscode://file${file.startsWith("/") ? "" : "/"}${file}:${source.line}`, label: "Open in VS Code" }] });
        break;
      }
      case "openCommit":
      case "openUncommitted": {
        const query = new URLSearchParams();
        if (message.type === "openCommit") {
          query.set("sha", message.sha);
          for (const file of message.files) query.append("file", file);
        } else query.set("file", message.file);
        const diff = await request<BrowserDetail>("/api/diff?" + query);
        detail({ ...diff, text: diff.text || "Git shows no changes." });
        break;
      }
      case "askAgent":
        await askAgent(message.prompt);
        break;
      case "openTerminal":
        try {
          await request("/api/terminal", { check: message.command !== undefined });
        } catch (error) {
          detail({ title: "Open a terminal in your app", warning: why(error),
            text: message.command ? `Run this in ${root}:\n\n${message.command}` : root, copy: !message.command });
        }
        break;
    }
  }

  function askAgent(prompt: string): Promise<boolean> {
    return new Promise(resolve => detail({
      title: "Send to your agent", text: codexPrompt(prompt), copy: true, onHandoff: resolve,
      links: [
        { url: "codex://threads/new?" + new URLSearchParams({ prompt: codexPrompt(prompt), ...(root && { path: root }) }), label: "Open in Codex" },
        { url: "vscode://anthropic.claude-code/open?" + new URLSearchParams({ prompt }), label: "Open in Claude Code" },
      ],
    }));
  }

  return {
    askAgent,
    savedPage: () => pageFromUrl(new URL(location.href)),
    savePage: page => {
      const url = pageUrl(page);
      if (url !== location.pathname + location.search) history.pushState(null, "", url);
    },
    savePosition: (flow, position) => history.replaceState(null, "", pageUrl({ name: "flow", flow, ...position })),
    onNavigate: fn => {
      const navigate = () => fn(pageFromUrl(new URL(location.href)));
      window.addEventListener("popstate", navigate);
      return () => window.removeEventListener("popstate", navigate);
    },
    onMessage: fn => {
      listener = fn;
      previous.clear();
      receivedChanges = undefined;
      const interval = window.setInterval(refresh, 2500);
      document.addEventListener("visibilitychange", refresh);
      window.addEventListener("focus", refresh);
      return () => {
        listener = undefined;
        clearInterval(interval);
        document.removeEventListener("visibilitychange", refresh);
        window.removeEventListener("focus", refresh);
      };
    },
    post: message => {
      switch (message.type) {
        case "ready": return void refresh();
        case "recordQaResult":
        case "noteQaResult":
        case "resetQaResults": return write(message);
        default: void action(message).catch(error => detail({ title: "Could not open this in Revelio", text: why(error) }));
      }
    },
  };
}
