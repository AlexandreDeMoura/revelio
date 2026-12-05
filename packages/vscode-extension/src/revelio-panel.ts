import os from "node:os";
import path from "node:path";
import * as vscode from "vscode";
import { activityFolder } from "../../../src/activity.js";
import { casebookFile } from "../../../src/casebook.js";
import { qaResultsFile } from "../../../src/qa-results.js";
import { knowledgeBaseReader } from "../../../src/read-knowledge-base.js";
import { openAnchor, openCommit, openFlowFile, openTerminal, openUncommitted } from "./actions";
import { activityMessage } from "../../../src/view/activity-message.js";
import { watchActivity } from "./activity-watch";
import { wantsPoll } from "../../../src/view/agent-work.js";
import { findClaude, readAgentSessions } from "../../../src/view/agent-sessions.js";
import { casebookMessage, changeCase, type CaseChange } from "../../../src/view/casebook-message.js";
import { changesMessage } from "../../../src/view/changes-message.js";
import { claudeCode, copyPrompt, handOff, handoffTargetsMessage } from "./handoff";
import { packageFolders } from "./install-folders";
import { revelioInstalled } from "./installed";
import { knowledgeBaseMessage } from "./knowledge-base-message";
import type { ActivityEvent, ExtensionMessage, FlowChange, SessionStatus, WebviewMessage } from "./messages";
import { changeQaResults, qaResultsMessage, type QaChange } from "../../../src/view/qa-results-message.js";
import { watchPersonalFile } from "./personal-file-watch";
import { anchoredFiles, refreshFor, refresher, type Refresh } from "./refresh";
import { newNonce, webviewHtml } from "./webview-html";

// How often the view asks Claude Code how its sessions are, in ms, while it is visible and a
// session may be working.
const POLL_MS = 5_000;

// The Revelio view: a tab in the editor that shows the webview built into `dist/webview`.
// There is at most one. Opening it again brings the one already open to the front.
export class RevelioPanel {
  static readonly viewType = "revelio.view";
  private static current: RevelioPanel | undefined;

  static show({ extensionUri, globalState }: vscode.ExtensionContext): void {
    if (RevelioPanel.current) {
      RevelioPanel.current.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      RevelioPanel.viewType,
      "Revelio",
      vscode.ViewColumn.Active,
      webviewOptions(extensionUri),
    );
    RevelioPanel.current = new RevelioPanel(panel, extensionUri, globalState);
  }

  // Takes over a Revelio view that VS Code restored after a reload or a restart.
  static revive(panel: vscode.WebviewPanel, { extensionUri, globalState }: vscode.ExtensionContext): void {
    RevelioPanel.current?.panel.dispose();
    RevelioPanel.current = new RevelioPanel(panel, extensionUri, globalState);
  }

  private readonly disposables: vscode.Disposable[] = [];
  private readonly readKnowledgeBase = knowledgeBaseReader();
  private watcher: vscode.FileSystemWatcher | undefined;
  // Watches the Builder's QA Results file, so what the web view records shows here too.
  private qaWatch: FileWatch | undefined;
  // Watches the Builder's Casebook file, so what another window records shows here too.
  private casebookWatch: FileWatch | undefined;
  private readonly refresh = refresher((what) => void this.send(what), 150);
  // The files the Anchors of the knowledge base last sent point to.
  private anchored = new Set<string>();
  // Counts the sends, so changes read for an older one are not sent after a newer one's.
  private sends = 0;
  // What git said of each Flow last, which a QA Result records as it is recorded.
  private flowChanges: Record<string, FlowChange> | null = null;
  // Watches the folder where Revelio records what the agent, the Stop hook and the terminal do.
  private activityWatch: { folder: string; watcher: vscode.Disposable } | undefined;
  private readonly activityRefresh = refresher(() => this.postActivity(), 100);
  // The events sent last, and what Claude Code said last of its sessions: null when not asked.
  private events: ActivityEvent[] = [];
  private sessions: Record<string, SessionStatus> | null = null;
  private readonly poll = setInterval(() => void this.pollSessions(), POLL_MS);
  private polling = false;

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    // What the extension remembers in every window: where the last prompt went.
    private readonly memory: vscode.Memento,
  ) {
    // A restored panel comes back without its options, so they are set here every time.
    panel.webview.options = webviewOptions(extensionUri);
    const asset = (file: string) =>
      panel.webview.asWebviewUri(vscode.Uri.joinPath(webviewRoot(extensionUri), file)).toString();
    panel.webview.html = webviewHtml({
      cspSource: panel.webview.cspSource,
      scriptUri: asset("webview.js"),
      styleUri: asset("webview.css"),
      nonce: newNonce(),
    });
    panel.webview.onDidReceiveMessage((message: WebviewMessage) => this.answer(message), null, this.disposables);
    panel.onDidDispose(() => this.dispose(), null, this.disposables);
    // What happened while the view was hidden shows as soon as it is visible again.
    panel.onDidChangeViewState(
      () => {
        if (!panel.visible) return;
        this.postInstalled(appRoot());
        this.postActivity();
      },
      null,
      this.disposables,
    );
    // An install above the folder open in VS Code is not seen by its file watcher.
    vscode.window.onDidCloseTerminal(() => this.postInstalled(appRoot()), null, this.disposables);
    vscode.workspace.onDidChangeWorkspaceFolders(
      () => {
        this.watch();
        void this.send("knowledgeBase");
      },
      null,
      this.disposables,
    );
    // The pop-up that hands a prompt to an agent may be open while the Builder installs one.
    vscode.extensions.onDidChange(() => this.postHandoffTargets(), null, this.disposables);
    this.watch();
  }

  private answer(message: WebviewMessage): void {
    const root = appRoot();
    switch (message.type) {
      case "ready":
        return void this.send("knowledgeBase");
      case "openAnchor":
        return void (root && openAnchor(root, message.at));
      case "openFlowFile":
        return void (root && openFlowFile(root, message.flow));
      case "readHandoffTargets":
        return this.postHandoffTargets();
      case "handOff":
        return void (root && handOff(root, message, this.memory).then((outcome) => this.post({ type: "handedOff", outcome })));
      case "copyPrompt":
        return void copyPrompt(message.prompt).then((copied) => this.post({ type: "promptCopied", copied }));
      case "openCommit":
        return void (root && openCommit(root, message.sha, message.files));
      case "openUncommitted":
        return void (root && openUncommitted(root, message.file));
      case "openTerminal":
        return openTerminal(root, message.command, message.folder);
      case "openFolder":
        return void vscode.commands.executeCommand("workbench.action.files.openFolder");
      case "recordQaResult":
      case "noteQaResult":
      case "resetQaResults":
        return void (root && this.changeQaResults(root, message));
      case "judgeCase":
      case "undoCase":
      case "followUpCase":
        return void (root && this.changeCase(root, message));
    }
  }

  // Writes the change, then sends the QA Results again: the page shows what the file holds.
  private changeQaResults(root: string, change: QaChange): void {
    let refused: string | undefined;
    try {
      refused = changeQaResults(root, os.homedir(), change, this.flowChanges?.[change.flow]?.uncommitted ?? false, this.readKnowledgeBase);
    } catch (error) {
      refused = (error as Error).message;
    }
    if (refused) void vscode.window.showErrorMessage(`Revelio did not record the QA Result: ${refused}`);
    this.postQaResults(root);
  }

  // Writes the change, then sends the Casebook again: the page shows what the file holds.
  private changeCase(root: string, change: CaseChange): void {
    let refused: string | undefined;
    try {
      refused = changeCase(root, os.homedir(), change, this.readKnowledgeBase);
    } catch (error) {
      refused = (error as Error).message;
    }
    if (refused) void vscode.window.showErrorMessage(`Revelio did not change your Casebook: ${refused}`);
    this.postCasebook(root);
  }

  private postCasebook(root: string | undefined): void {
    this.post(casebookMessage(root, os.homedir()));
  }

  private postInstalled(root: string | undefined): void {
    if (!root) return;
    this.post(revelioInstalled(root) ? { type: "installed", installed: true } : { type: "installed", installed: false, packageFolders: packageFolders(root) });
  }

  private postHandoffTargets(): void {
    this.post(handoffTargetsMessage(this.memory));
  }

  private postQaResults(root: string | undefined): void {
    try {
      this.post(qaResultsMessage(root, os.homedir()));
    } catch (error) {
      void vscode.window.showErrorMessage(`Revelio cannot read your QA Results: ${(error as Error).message}`);
    }
  }

  // The knowledge base and the QA Results first, unless only what git says is asked for, then
  // what git says of its Flows, which takes longer.
  private async send(what: Refresh): Promise<void> {
    const send = ++this.sends;
    const root = appRoot();
    this.watchPersonalFiles(root);
    this.watchActivity(root);
    const message = knowledgeBaseMessage(root, this.readKnowledgeBase);
    if (what === "knowledgeBase") {
      this.anchored = message.type === "knowledgeBase" ? anchoredFiles(message.knowledgeBase) : new Set();
      this.postInstalled(root);
      this.post(message);
      this.postQaResults(root);
      this.postCasebook(root);
      // The Mapping record is in the knowledge base.
      this.postActivity();
    }
    const changes = await changesMessage(root, os.homedir(), message.type === "knowledgeBase" ? message.knowledgeBase : undefined);
    if (send !== this.sends) return;
    this.flowChanges = changes.flows;
    this.post(changes);
  }

  // Sends the knowledge base again when a file of it is written, added or removed, so what an
  // agent just wrote shows, and what git says again when a commit moves git or the code an
  // Anchor points to changes, so the Flow page's last change and changes not committed hold.
  private watch(): void {
    this.watcher?.dispose();
    const folder = vscode.workspace.workspaceFolders?.[0];
    this.watcher = folder ? vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, "**")) : undefined;
    const changed = (uri: vscode.Uri) => {
      if (!folder) return;
      const file = path.relative(folder.uri.fsPath, uri.fsPath).split(path.sep).join("/");
      const what = refreshFor(file, this.anchored);
      if (what) this.refresh.schedule(what);
    };
    this.watcher?.onDidCreate(changed);
    this.watcher?.onDidChange(changed);
    this.watcher?.onDidDelete(changed);
  }

  // Watches the QA Results and the Casebook of the app open now. They move with the app's first
  // commit, so they are found again each time the view sends, as a first commit or another folder
  // can change them.
  private watchPersonalFiles(root: string | undefined): void {
    this.qaWatch = watchAgain(this.qaWatch, root && qaResultsFile(root, os.homedir()), "QA Results", () => this.postQaResults(appRoot()));
    this.casebookWatch = watchAgain(this.casebookWatch, root && casebookFile(root, os.homedir()), "Casebook", () => this.postCasebook(appRoot()));
  }

  // Watches the activity folder of the app open now, which moves with its first commit as the QA
  // Results file does.
  private watchActivity(root: string | undefined): void {
    const folder = root && activityFolder(root, os.homedir());
    if (folder === this.activityWatch?.folder) return;
    this.activityWatch?.watcher.dispose();
    this.activityWatch = undefined;
    if (!folder) return;
    try {
      this.activityWatch = { folder, watcher: watchActivity(folder, () => this.activityRefresh.schedule("changes")) };
    } catch {
      // The Overview then shows only what the files say.
    }
  }

  private postActivity(): void {
    const message = activityMessage(appRoot(), os.homedir(), this.sessions);
    this.events = message.events;
    this.post(message);
  }

  // Asks Claude Code how its sessions are, while the view is visible and the events, or its last
  // answer, say one may be working. It sends the activity again when the answer changes.
  private async pollSessions(): Promise<void> {
    const root = appRoot();
    if (this.polling || !this.panel.visible || !root) return;
    const mayWork = wantsPoll(this.events, Date.now()) || Object.values(this.sessions ?? {}).some((status) => status !== "idle");
    const claude = mayWork ? findClaude(process.env, os.homedir(), vscode.extensions.getExtension(claudeCode)?.extensionPath) : undefined;
    this.polling = true;
    try {
      const sessions = (claude ? await readAgentSessions(claude, root) : undefined) ?? null;
      if (JSON.stringify(sessions) === JSON.stringify(this.sessions)) return;
      this.sessions = sessions;
      this.postActivity();
    } finally {
      this.polling = false;
    }
  }

  private post(message: ExtensionMessage): void {
    void this.panel.webview.postMessage(message);
  }

  private dispose(): void {
    if (RevelioPanel.current === this) RevelioPanel.current = undefined;
    this.refresh.stop();
    this.activityRefresh.stop();
    clearInterval(this.poll);
    this.watcher?.dispose();
    this.qaWatch?.watcher.dispose();
    this.casebookWatch?.watcher.dispose();
    this.activityWatch?.watcher.dispose();
    for (const disposable of this.disposables.splice(0)) disposable.dispose();
  }
}

type FileWatch = { file: string; watcher: vscode.Disposable };

// The watch on `file`: the one there is when it is on that file, else a new one in its place.
function watchAgain(was: FileWatch | undefined, file: string | undefined, what: string, changed: () => void): FileWatch | undefined {
  if (file === was?.file) return was;
  was?.watcher.dispose();
  if (!file) return undefined;
  try {
    return { file, watcher: watchPersonalFile(file, changed) };
  } catch (error) {
    void vscode.window.showErrorMessage(`Revelio cannot watch your ${what}: ${(error as Error).message}`);
    return undefined;
  }
}

// The app whose knowledge base the view shows: the first folder open in VS Code.
function appRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

// Where the webview is built: the only folder it may load files from.
function webviewRoot(extensionUri: vscode.Uri): vscode.Uri {
  return vscode.Uri.joinPath(extensionUri, "dist", "webview");
}

function webviewOptions(extensionUri: vscode.Uri): vscode.WebviewOptions {
  return { enableScripts: true, localResourceRoots: [webviewRoot(extensionUri)] };
}
