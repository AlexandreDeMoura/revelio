import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { agentWork } from "../../../../src/view/agent-work.js";
import { agentAt } from "../../../../src/view/handoff.js";
import type { Activity, CasebookState, ExtensionMessage, KnowledgeBase, QaResult, QaResults } from "../../src/messages";
import { activityHappenings, activityWords, liveWork, merged, withSources } from "./activity";
import { BugOrFeature, CasesBand, isCasesPage, Reading } from "./bug-or-feature";
import { ChangesPage } from "./changes-page";
import { FlowPage, type FlowActions, type FlowLink, type ShownPart, type Tab } from "./flow-page";
import type { Search } from "./go-to";
import { useHandoff, type AskAgent } from "./handoff-dialog";
import type { Handed, Host, Page } from "./host";
import { happenings, recordHappenings, type Happening } from "./happening-now";
import { NothingMappedPage } from "./nothing-mapped-page";
import { OverviewPage, useNow } from "./overview-page";
import { currentCases, newCases, pressing, type Unreadable } from "./to-cases";
import { toChanges } from "./to-changes";
import { Toolbar } from "./toolbar";
import { askPrompt, fixPrompt, flowOrder, toFlow } from "./to-flow";
import { searchEntries, toNavigation } from "./to-navigation";
import { checkCommand, installCommand, toOverview, writePrompt } from "./to-overview";
import { useReview } from "./use-review";

type Installed = { installed: true } | { installed: false; packageFolders: string[] };

type KnowledgeBaseMessage = Extract<ExtensionMessage, { type: "knowledgeBase" }>;
type Problems = NonNullable<KnowledgeBaseMessage["problems"]>;
const NO_PROBLEMS: Problems = [];

// What git says of the Flows, as the extension sent it last.
type GitSays = Omit<Extract<ExtensionMessage, { type: "changes" }>, "type">;

// What the agent did, until the extension has sent it.
const NO_ACTIVITY: Activity = { events: [], sessions: null, mapping: null };

// Happening now keeps this many, the newest first.
const FEED_KEPT = 50;
// Give short writes time to finish even when there are no agent activity events.
const WRITE_GRACE_MS = 5_000;

// The Revelio view: a page, and the pop-up that hands a prompt to an agent when one is asked for.
export function App({ host }: { host: Host }) {
  const { askAgent, dialog } = useHandoff(host);
  return (
    <>
      <Pages host={host} askAgent={askAgent} />
      {dialog}
    </>
  );
}

// The pages: the Overview of the knowledge base the extension sends, Changes, or the Flow
// page of one of its Flows, shown again each time the extension sends it. A QA Result the Builder
// records shows at once, before the extension sends the QA Results again. What changed in the
// knowledge base since the view opened is kept for the Overview's Happening now, with what the
// agent and the terminal did since then.
function Pages({ host, askAgent }: { host: Host; askAgent: AskAgent }) {
  const [received, setReceived] = useState<KnowledgeBaseMessage | { type: "noWorkspace" }>();
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [unreadableSince, setUnreadableSince] = useState<number>();
  // Undefined until the extension has sent it.
  const [git, setGit] = useState<GitSays>();
  // The page chosen, the tab a Flow page opens on, and the Part it opens with when one was asked for.
  const [chosen, setChosen] = useState<Page>(() => host.savedPage());
  // Counts the times a page was chosen, so that choosing the page shown opens it again, as new.
  const [visit, setVisit] = useState(0);
  // Null when results cannot be recorded; undefined until the extension has sent them.
  const [qaResults, setQaResults] = useState<QaResults | null>();
  // Undefined until the host sends the Casebook.
  const [casebook, setCasebook] = useState<CasebookState>();
  // The Areas open in the Overview's list: none at first, so Happening now shows without a scroll.
  const [openAreas, setOpenAreas] = useState<ReadonlySet<string>>(new Set());
  // What the agent, the Stop hook and the terminal did, as the extension sent it last.
  const [activity, setActivity] = useState<Activity>(NO_ACTIVITY);
  // Whether Revelio is installed, and where it can install when it is not. The browser never gets
  // it, and runs from an installed Revelio.
  const [installed, setInstalled] = useState<Installed>({ installed: true });
  // Happening now lists only what happened once the view was open.
  const [openedAt] = useState(() => Date.now());
  // Whether the agent still works is read again every few seconds.
  const now = useNow(activity.events.length > 0 || unreadableSince !== undefined);
  const work = agentWork(activity.events, activity.sessions, now);

  useEffect(() => {
    const stop = host.onMessage((message) => {
      if (message.type === "knowledgeBase") {
        const seenAt = Date.now();
        setUnreadableSince((was) => message.problems?.length ? was ?? seenAt : undefined);
        setReceived(message);
        setRefreshFailed(false);
      } else if (message.type === "noWorkspace") {
        setReceived(message);
        setUnreadableSince(undefined);
        setRefreshFailed(false);
      } else if (message.type === "changes") {
        const { type: _, ...says } = message;
        setGit(says);
      }
      else if (message.type === "qaResults") setQaResults(message.results);
      else if (message.type === "casebook") setCasebook(message.state);
      else if (message.type === "activity") setActivity({ events: message.events, sessions: message.sessions, mapping: message.mapping });
      else if (message.type === "installed") setInstalled(message);
      else if (message.type === "error") setRefreshFailed(true);
    });
    host.post({ type: "ready" });
    return stop;
  }, [host]);

  useEffect(() => host.onNavigate?.(page => {
    setChosen(page);
    setVisit(was => was + 1);
  }), [host]);

  if (received?.type === "noWorkspace") {
    return (
      <Notice action={{ label: "Open a folder", run: () => host.post({ type: "openFolder" }) }}>
        Open your app's folder in VS Code to see its Knowledge base.
      </Notice>
    );
  }
  if (!received && !refreshFailed && isCasesPage(chosen)) return <Reading />;
  if (!received) return <Notice>{refreshFailed ? "Revelio could not read the Knowledge base. It will try again." : "Reading the knowledge base…"}</Notice>;

  const problems = received.problems ?? NO_PROBLEMS;
  const stopped = unreadableSince !== undefined && activity.events.some((event) =>
    (event.event === "stopped" || event.event === "ended") && Date.parse(event.at) >= unreadableSince,
  );
  const updating = !!work || (!stopped && unreadableSince !== undefined && now - unreadableSince < WRITE_GRACE_MS);
  const show = (other: Page, tab: Tab = "read", part?: ShownPart) => {
    const target = other.name === "flow" ? { ...other, ...(tab === "check" && { tab }), ...part } : other;
    setChosen(target);
    setVisit((was) => was + 1);
    host.savePage(other);
  };
  const checkInTerminal = () => host.post({ type: "openTerminal", command: checkCommand });

  return (
    <>
      <KnowledgeBaseNotice problems={problems} updating={updating} refreshFailed={refreshFailed} checkInTerminal={checkInTerminal} />
      <PageBoundary knowledgeBase={received.knowledgeBase} visit={visit} fallback={
        <>
          <Toolbar crumbs="Revelio" onOverview={() => show({ name: "overview" })} onChanges={() => show({ name: "changes" })} />
          <Notice>Revelio could not show this page.</Notice>
        </>
      }>
        <PageContent
          kb={received.knowledgeBase} problems={problems} chosen={chosen} visit={visit} show={show}
          git={git} activity={activity} installed={installed} work={work} openedAt={openedAt}
          updating={updating} casebook={casebook} setCasebook={setCasebook}
          openAreas={openAreas} setOpenAreas={setOpenAreas} qaResults={qaResults} setQaResults={setQaResults}
          host={host} askAgent={askAgent} checkInTerminal={checkInTerminal}
        />
      </PageBoundary>
    </>
  );
}

function PageContent({
  kb, problems, chosen, visit, show, git, activity, installed, work, openedAt, updating, casebook, setCasebook,
  openAreas, setOpenAreas, qaResults, setQaResults, host, askAgent, checkInTerminal,
}: {
  kb: KnowledgeBase;
  problems: Problems;
  chosen: Page;
  visit: number;
  show: (page: Page, tab?: Tab, part?: ShownPart) => void;
  git: GitSays | undefined;
  activity: Activity;
  installed: Installed;
  work: ReturnType<typeof agentWork>;
  openedAt: number;
  // Whether the knowledge base is being written.
  updating: boolean;
  casebook: CasebookState | undefined;
  setCasebook: (state: CasebookState) => void;
  openAreas: ReadonlySet<string>;
  setOpenAreas: Dispatch<SetStateAction<ReadonlySet<string>>>;
  qaResults: QaResults | null | undefined;
  setQaResults: Dispatch<SetStateAction<QaResults | null | undefined>>;
  host: Host;
  askAgent: AskAgent;
  checkInTerminal: () => void;
}) {
  const [feed, setFeed] = useState<Happening[]>([]);
  const addToFeed = (found: Happening[]) => {
    if (found.length) setFeed((was) => [...found.reverse(), ...was].slice(0, FEED_KEPT));
  };
  // Where the Builder last handed the first mapping, kept while other pages show: it says where the agent is.
  const [mappedBy, setMappedBy] = useState<Handed>(false);
  const last = useRef<KnowledgeBase>(undefined);
  useEffect(() => {
    const previous = last.current;
    last.current = kb;
    if (!previous) return;
    if (previous.repo.root !== kb.repo.root) {
      setFeed([]);
      setMappedBy(false);
      return;
    }
    addToFeed(happenings(previous, kb, Date.now()));
  }, [kb]);
  const { root } = kb.repo;
  const lastRecord = useRef<{ root: string; mapping: Activity["mapping"] }>(undefined);
  useEffect(() => {
    if (activity === NO_ACTIVITY) return;
    const previous = lastRecord.current;
    lastRecord.current = { root, mapping: activity.mapping };
    if (previous?.root === root) addToFeed(recordHappenings(previous.mapping, activity.mapping, Date.now()));
  }, [activity, root]);
  // The agent that maps is not the one the prompt went to: where it is can't be told.
  const mappingAgent = work?.mapping ? (work.latest.agent === "codex" ? "Codex" : "Claude Code") : undefined;
  useEffect(() => {
    if (mappingAgent && typeof mappedBy === "string" && (agentAt[mappedBy]?.agent ?? mappingAgent) !== mappingAgent) setMappedBy(true);
  }, [mappingAgent, mappedBy]);
  const words = useMemo(() => activityWords(kb, activity.mapping), [kb, activity.mapping]);
  const allFeed = useMemo(
    () => merged(activityHappenings(activity.events, openedAt, words), withSources(feed, activity.events)),
    [words, activity.events, openedAt, feed],
  );
  const review = useReview(host, root, casebook, setCasebook);
  const { cases, unreadable: badFlags } = useMemo(() => currentCases(kb), [kb]);
  // A file being written is not one that cannot be read.
  const unreadable: Unreadable[] = [
    ...badFlags,
    ...(updating ? [] : problems.filter(({ file }) => file.startsWith("knowledge-base/flows")).map(({ file, detail }) => ({
      file, detail, ...(file.endsWith(".yaml") && { flow: file.slice("knowledge-base/flows/".length, -".yaml".length) }),
    }))),
  ];
  const casesNow = useNow(isCasesPage(chosen));
  const order = flowOrder(kb);
  const unreadableFlow = chosen.name === "flow" && problems.some(({ file }) =>
    file === `knowledge-base/flows/${chosen.flow}.yaml` || file === "knowledge-base/flows",
  );
  const missing = chosen.name === "flow" && !order.includes(chosen.flow) && !unreadableFlow;
  const page: Page = missing ? { name: "overview" } : chosen;
  const pageKey = page.name === "flow" ? `flow:${page.flow}` : page.name;
  useLayoutEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [pageKey, visit]);

  const changes = git?.flows;
  const askToMap = () => askAgent({ kind: "map", title: "Map the app with an agent", prompt: writePrompt() });
  const askToMapFirst = async () => {
    const to = await askToMap();
    if (to !== false) setMappedBy(to);
    return to;
  };
  const askToWrite = (flowToWrite: string) =>
    askAgent({ kind: "write", title: `Write “${flowToWrite}” with an agent`, prompt: writePrompt(flowToWrite) });
  const openFlow = (other: string) => show({ name: "flow", flow: other });
  const openOverview = () => show({ name: "overview" });
  const openChanges = () => show({ name: "changes" });
  // "Go to a Flow or Part", in the toolbar of every page.
  const search: Search = {
    entries: searchEntries(kb),
    open: (entry) =>
      entry.kind === "flow"
        ? openFlow(entry.flow)
        : show({ name: "flow", flow: entry.flow }, "read", { path: entry.path, step: entry.step, part: entry.part }),
  };

  const anyFlow = order.length > 0 || Object.values(kb.areas).some((area) => Object.keys(area.flows_to_write ?? {}).length > 0);
  if (isCasesPage(page)) {
    return (
      <BugOrFeature
        page={page}
        app={kb.repo.name}
        cases={cases}
        unreadable={unreadable}
        mapped={anyFlow || problems.length > 0}
        casebook={casebook}
        review={review}
        hasFlow={(id) => order.includes(id)}
        search={search}
        now={casesNow}
        actions={{
          show,
          openAnchor: (at) => host.post({ type: "openAnchor", at }),
          openFlowFile: (id) => host.post({ type: "openFlowFile", flow: id }),
          askToMap: askToMapFirst,
          askAgent,
          readAgain: () => host.post({ type: "ready" }),
        }}
      />
    );
  }
  const waiting = newCases(cases, review.cases);
  const underWay = review.section !== undefined && review.section.at < review.section.cases.length;
  const band = (
    <CasesBand
      casebook={casebook}
      fresh={waiting.length}
      pressing={pressing(waiting)}
      under={underWay}
      judge={() => {
        // A closed Section gives way to the next one.
        if (review.section && !underWay) review.startSection(waiting);
        show({ name: "cases" });
      }}
      openBook={() => {
        review.setBookFrom("overview");
        show({ name: "casebook" });
      }}
    />
  );

  if (page.name === "flow" && unreadableFlow && !order.includes(page.flow)) {
    return (
      <>
        <Toolbar crumbs={kb.repo.name} onOverview={openOverview} onChanges={openChanges} search={search} />
        <Notice>This Flow will open as soon as Revelio can read its file.</Notice>
      </>
    );
  }

  if (page.name === "changes") {
    return (
      <ChangesPage
        app={kb.repo.name}
        changes={git && (git.recent === null ? null : toChanges(kb, git.recent))}
        search={search}
        actions={{
          openOverview,
          openFlow,
          checkByHand: (other) => show({ name: "flow", flow: other }, "check"),
          openCommit: (sha, files) => host.post({ type: "openCommit", sha, files }),
        }}
      />
    );
  }

  const flow = page.name === "flow" ? toFlow(kb, page.flow, changes) : undefined;
  if (!flow) {
    const overview = toOverview(kb, git?.newFlows);
    const live = liveWork(work, overview, words, activity.mapping);
    if (overview.written === 0 && overview.toWrite === 0 && !problems.length)
      return (
        <NothingMappedPage
          app={overview.app}
          installed={installed.installed}
          packageFolders={installed.installed ? undefined : installed.packageFolders}
          areas={activity.mapping?.areas.map(({ name }) => name) ?? []}
          live={live}
          areaPicked={work?.area !== undefined}
          handedTo={mappedBy}
          feed={allFeed}
          cases={Object.keys(review.cases).length > 0 && band}
          actions={{
            openChanges,
            askToMap: askToMapFirst,
            install: (folder) => host.post({ type: "openTerminal", command: installCommand, ...(folder && { folder }) }),
            openTerminal: () => host.post({ type: "openTerminal" }),
          }}
        />
      );
    return (
      <OverviewPage
        overview={overview}
        feed={allFeed}
        live={live}
        openAreas={openAreas}
        search={search}
        cases={band}
        actions={{
          openFlow,
          openChanges,
          toggleArea: (area) =>
            setOpenAreas((was) => {
              const now = new Set(was);
              if (!now.delete(area)) now.add(area);
              return now;
            }),
          askToMap,
          askToWrite,
          checkInTerminal,
        }}
      />
    );
  }
  const id = flow.id;
  const at = order.indexOf(id);
  const link = (other: string | undefined): FlowLink | undefined =>
    other === undefined ? undefined : { name: kb.flows[other]?.name ?? other, open: () => openFlow(other) };
  const actions: FlowActions = {
    openFlow,
    openOverview,
    openChanges,
    openFlowFile: () => host.post({ type: "openFlowFile", flow: id }),
    openAnchor: (anchor) => host.post({ type: "openAnchor", at: anchor }),
    askAbout: (part) => askAgent({ kind: "part", title: `Ask an agent about “${part.name}”`, prompt: askPrompt(flow, part) }),
    openLastChange: () => {
      const last = changes?.[id]?.last;
      if (last) host.post({ type: "openCommit", sha: last.sha, files: last.files });
    },
    recordQaResult: (path, step, state, note) => {
      host.post({ type: "recordQaResult", flow: id, path, step, state, note });
      setQaResults((was) => onPath(was, id, path, (steps) => ({ ...steps, [step]: { state, note, date: new Date().toISOString() } })));
    },
    noteQaResult: (path, step, note) => {
      host.post({ type: "noteQaResult", flow: id, path, step, note });
      setQaResults((was) =>
        onPath(was, id, path, (steps) => (Object.hasOwn(steps, step) ? { ...steps, [step]: { ...steps[step]!, note } } : steps)),
      );
    },
    resetQaResults: (path) => {
      host.post({ type: "resetQaResults", flow: id, path });
      setQaResults((was) => onPath(was, id, path, () => ({})));
    },
    askToFix: (path, failed) =>
      askAgent({
        kind: "qa",
        title: `Ask an agent to fix ${failed.length === 1 ? "a failed QA Step" : `${failed.length} failed QA Steps`}`,
        prompt: fixPrompt(flow, path, failed),
      }),
    openTerminal: () => host.post({ type: "openTerminal" }),
    askToWrite: (flowToWrite) => (flowToWrite === undefined ? askToMap() : askToWrite(flowToWrite)),
  };

  // Keyed by Flow and by visit, so a Part open on one Flow is not open on the next, and a Part
  // the search goes to opens even on the Flow shown.
  return (
    <FlowPage
      key={`${id}:${visit}`}
      flow={flow}
      actions={actions}
      previous={link(order[at - 1])}
      next={link(order[at + 1])}
      results={qaResults?.[id]}
      recordable={qaResults !== null}
      tab={chosen.name === "flow" ? chosen.tab : undefined}
      position={chosen.name === "flow" ? chosen : undefined}
      savePosition={host.savePosition}
      areas={toNavigation(kb, changes)}
      search={search}
      showPart={chosen.name === "flow" && chosen.part && chosen.step !== undefined
        ? { path: chosen.path ?? "main", step: chosen.step, part: chosen.part } : undefined}
    />
  );
}

// The QA Results with those of one path of one Flow changed. Results that cannot be recorded stay as they are.
function onPath(
  results: QaResults | null | undefined,
  flow: string,
  path: string,
  change: (steps: Record<string, QaResult>) => Record<string, QaResult>,
): QaResults | null | undefined {
  if (results === null) return results;
  const paths = results?.[flow] ?? {};
  return { ...results, [flow]: { ...paths, [path]: change(paths[path] ?? {}) } };
}

function Notice({ children, action }: { children: string; action?: { label: string; run(): void } }) {
  return (
    <main className="notice">
      <p>{children}</p>
      {action && (
        <button type="button" className="primary-button" onClick={action.run}>
          {action.label}
        </button>
      )}
    </main>
  );
}

function KnowledgeBaseNotice({ problems, updating, refreshFailed, checkInTerminal }: {
  problems: Problems;
  updating: boolean;
  refreshFailed: boolean;
  checkInTerminal: () => void;
}) {
  if (!problems.length && !refreshFailed) return null;
  if (!problems.length || updating) {
    return (
      <p className="knowledge-base-notice passive" role="status">
        {problems.length ? "The Knowledge base is being updated." : "Revelio could not refresh the Knowledge base. It will try again."}
      </p>
    );
  }
  return (
    <aside className="knowledge-base-notice" aria-label="Knowledge base files Revelio could not read">
      <p role="status">Revelio still can’t read {problems.length === 1 ? "this file" : "these files"}.</p>
      <ul>{problems.map(({ file }) => <li key={file}><code>{file}</code></li>)}</ul>
      <button type="button" className="link" onClick={checkInTerminal}>Run the check in the terminal</button>
      <details>
        <summary>Technical details</summary>
        {problems.map(({ file, detail }) => <pre key={file}>{file}{"\n"}{detail}</pre>)}
      </details>
    </aside>
  );
}

type BoundaryProps = { knowledgeBase: KnowledgeBase; visit: number; children: ReactNode; fallback: ReactNode };
type BoundaryState = Pick<BoundaryProps, "knowledgeBase" | "visit"> & { failed: boolean };

// Keep the host connection and the Builder's page choice outside the boundary.
// Retry the page when fresh data arrives or the Builder chooses another page.
class PageBoundary extends Component<BoundaryProps, BoundaryState> {
  state = { knowledgeBase: this.props.knowledgeBase, visit: this.props.visit, failed: false };

  static getDerivedStateFromProps({ knowledgeBase, visit }: BoundaryProps, previous: BoundaryState): BoundaryState | null {
    return knowledgeBase !== previous.knowledgeBase || visit !== previous.visit ? { knowledgeBase, visit, failed: false } : null;
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
