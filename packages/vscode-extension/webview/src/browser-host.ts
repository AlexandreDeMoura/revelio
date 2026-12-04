import {
  targetsIn,
  type HandoffOutcome,
  type HandoffTarget,
  type UnavailableTargets,
} from "../../../../src/view/handoff.js";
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
};

type Snapshot = { messages: ExtensionMessage[]; changesKey: string };
type Source = { file: string; absolute: string; text: string; line: number; warning?: string };
const writeEndpoints = {
  recordQaResult: "result", noteQaResult: "note", resetQaResults: "result-reset",
  judgeCase: "casebook", undoCase: "casebook", followUpCase: "casebook",
} as const;
type PersonalWrite = Extract<WebviewMessage, { type: keyof typeof writeEndpoints }>;

async function request<T>(url: string, data?: unknown): Promise<T> {
  const response = await fetch(url, data === undefined ? {} : {
    method: "POST", headers: { "content-type": "application/json", prefer: "return=minimal" }, body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? response.statusText);
  return result;
}

const why = (error: unknown) => error instanceof Error ? error.message : String(error);

// Where the Builder's last prompt went.
const LAST = "revelio-handoff-target";
const noServer = "Revelio’s server didn’t answer: run npx revelio-ai view again.";
async function copyPrompt(prompt: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(prompt);
    return true;
  } catch {
    return false;
  }
}

function lastTarget(): HandoffTarget | null {
  try {
    const last = localStorage.getItem(LAST);
    return targetsIn.browser.find(target => target === last) ?? null;
  } catch { return null; }
}

export function browserHost(detail: (view: BrowserDetail) => void): Host {
  const listeners = new Set<(message: ExtensionMessage) => void>();
  const previous = new Map<string, string>();
  let receivedChanges: string | undefined;
  let loadingChanges = false;
  let pendingWrites = 0;
  let writeRevision = 0;
  let writes = Promise.resolve();
  let reading = false;
  let retry = false;
  let root = "";
  // The app's folder as a terminal names it, once the server has said.
  let app: string | undefined;

  const send = (message: ExtensionMessage) => listeners.forEach(listener => listener(message));

  function deliver(message: ExtensionMessage) {
    if (!listeners.size) return;
    const json = JSON.stringify(message);
    if (previous.get(message.type) === json) return;
    previous.set(message.type, json);
    send(message);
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
    if (!listeners.size || document.hidden) return;
    if (reading) { retry = true; return; }
    reading = true;
    const revision = writeRevision;
    try {
      const snapshot = await request<Snapshot>("/api/view");
      previous.delete("error");
      for (const message of snapshot.messages) {
        // An older poll must not undo an optimistic edit in either personal file.
        if ((message.type === "qaResults" || message.type === "casebook") && (pendingWrites || revision !== writeRevision)) continue;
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

  function write(message: PersonalWrite) {
    const endpoint = writeEndpoints[message.type];
    const casebook = endpoint === "casebook";
    writeRevision++;
    pendingWrites++;
    writes = writes.then(async () => {
      try {
        await request("/api/" + endpoint, message);
      } catch (error) {
        detail({ title: casebook ? "Could not change your Casebook" : "Could not save the QA Result", text: why(error) });
      } finally {
        pendingWrites--;
        previous.delete(casebook ? "casebook" : "qaResults");
        if (!pendingWrites) void refresh();
      }
    });
  }

  async function action(message: Exclude<WebviewMessage, PersonalWrite | { type: "ready" }>) {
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

  async function readHandoffTargets() {
    let unavailable: UnavailableTargets;
    try {
      ({ unavailable, app } = await request<{ unavailable: UnavailableTargets; app: string }>("/api/handoff"));
    } catch {
      unavailable = { claudeTerm: { reason: noServer }, codexTerm: { reason: noServer } };
    }
    send({ type: "handoffTargets", unavailable, last: lastTarget() });
  }

  // Puts the prompt where the Builder chose. The browser lets a page copy only while it answers a
  // click, so the prompt is copied before anything else.
  async function handOff(target: HandoffTarget, prompt: string) {
    const copied = await copyPrompt(prompt);
    const outcome: HandoffOutcome = { opened: null, copied, app: app ?? root };
    if (target === "claudeTerm" || (target === "codexTerm" && copied)) {
      try {
        await request("/api/handoff", { target, prompt });
        outcome.opened = true;
      } catch (error) {
        outcome.opened = false;
        // fetch itself fails with a TypeError.
        outcome.why = error instanceof TypeError ? noServer : why(error);
      }
    }
    if (outcome.opened || (target === "copy" && copied)) {
      try { localStorage.setItem(LAST, target); } catch { /* preferences are optional */ }
    }
    send({ type: "handedOff", outcome });
  }

  let interval: number | undefined;
  function startReading() {
    previous.clear();
    receivedChanges = undefined;
    interval = window.setInterval(refresh, 2500);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
  }
  function stopReading() {
    clearInterval(interval);
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("focus", refresh);
  }

  return {
    view: "browser",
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
    // The page listens, and the pop-up too while it is open.
    onMessage: fn => {
      listeners.add(fn);
      if (listeners.size === 1) startReading();
      return () => {
        if (listeners.delete(fn) && !listeners.size) stopReading();
      };
    },
    post: message => {
      switch (message.type) {
        case "ready": return void refresh();
        case "recordQaResult":
        case "noteQaResult":
        case "resetQaResults":
        case "judgeCase":
        case "undoCase":
        case "followUpCase": return write(message);
        case "readHandoffTargets": return void readHandoffTargets();
        case "handOff": return void handOff(message.target, message.prompt);
        case "copyPrompt": return void copyPrompt(message.prompt).then(copied => send({ type: "promptCopied", copied }));
        default: void action(message).catch(error => detail({ title: "Could not open this in Revelio", text: why(error) }));
      }
    },
  };
}
