import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { agentWork } from "../../../../src/view/agent-work.js";
import type { Activity, ExtensionMessage, KnowledgeBase, QaResult, QaResults } from "../../src/messages";
import { activityHappenings, activityWords, liveWork, merged, withSources } from "./activity";
import { ChangesPage } from "./changes-page";
import { FlowPage, type FlowActions, type FlowLink, type ShownPart, type Tab } from "./flow-page";
import type { Search } from "./go-to";
import { useHandoff, type AskAgent } from "./handoff-dialog";
import type { Host, Page } from "./host";
import { happenings, type Happening } from "./happening-now";
import { OverviewPage, useNow } from "./overview-page";
import { toChanges } from "./to-changes";
import { askPrompt, fixPrompt, flowOrder, toFlow } from "./to-flow";
import { searchEntries, toNavigation } from "./to-navigation";
import { checkCommand, toOverview, writePrompt } from "./to-overview";

// The knowledge base, or why there is none.
type Received = { knowledgeBase: KnowledgeBase } | { error: string } | undefined;

// What git says of the Flows, as the extension sent it last.
type GitSays = Omit<Extract<ExtensionMessage, { type: "changes" }>, "type">;

// Happening now keeps this many, the newest first.
const FEED_KEPT = 50;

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
  const [received, setReceived] = useState<Received>();
  // Undefined until the extension has sent it.
  const [git, setGit] = useState<GitSays>();
  const changes = git?.flows;
  // The Flows whose file git sees as new, not committed yet.
  const newFlows = git?.newFlows ?? [];
  // The page chosen, the tab a Flow page opens on, and the Part it opens with when one was asked for.
  const [chosen, setChosen] = useState<Page>(() => host.savedPage());
  // Counts the times a page was chosen, so that choosing the page shown opens it again, as new.
  const [visit, setVisit] = useState(0);
  // Null when results cannot be recorded; undefined until the extension has sent them.
  const [qaResults, setQaResults] = useState<QaResults | null>();
  const [feed, setFeed] = useState<Happening[]>([]);
  // The Areas open in the Overview's list: none at first, so Happening now shows without a scroll.
  const [openAreas, setOpenAreas] = useState<ReadonlySet<string>>(new Set());
  // The knowledge base the extension sent last, to say what the next one changed.
  const last = useRef<KnowledgeBase>(undefined);
  // What the agent, the Stop hook and the terminal did, as the extension sent it last.
  const [activity, setActivity] = useState<Activity>({ events: [], sessions: null, mapping: null });
  // Happening now lists only what happened once the view was open.
  const [openedAt] = useState(() => Date.now());
  // Whether the agent still works is read again every few seconds.
  const now = useNow(activity.events.length > 0);

  useEffect(() => {
    const stop = host.onMessage((message) => {
      if (message.type === "knowledgeBase") {
        const found = last.current ? happenings(last.current, message.knowledgeBase, Date.now()) : [];
        last.current = message.knowledgeBase;
        if (found.length) setFeed((was) => [...found.reverse(), ...was].slice(0, FEED_KEPT));
        setReceived({ knowledgeBase: message.knowledgeBase });
      }
      else if (message.type === "changes") {
        const { type: _, ...says } = message;
        setGit(says);
      }
      else if (message.type === "qaResults") setQaResults(message.results);
      else if (message.type === "activity") setActivity({ events: message.events, sessions: message.sessions, mapping: message.mapping });
      else if (message.type === "error") setReceived({ error: message.message });
    });
    host.post({ type: "ready" });
    return stop;
  }, [host]);

  useEffect(() => host.onNavigate?.(page => {
    setChosen(page);
    setVisit(was => was + 1);
  }), [host]);

  const order = received && "knowledgeBase" in received ? flowOrder(received.knowledgeBase) : [];
  // The page chosen, unless it is a Flow the knowledge base no longer has: the Overview then.
  const page: Page = chosen.name === "flow" && !order.includes(chosen.flow) ? { name: "overview" } : chosen;
  const pageKey = page.name === "flow" ? `flow:${page.flow}` : page.name;
  // A page opens at its top.
  useLayoutEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [pageKey, visit]);

  const kbShown = received && "knowledgeBase" in received ? received.knowledgeBase : undefined;
  const words = useMemo(() => kbShown && activityWords(kbShown, activity.mapping), [kbShown, activity.mapping]);
  const allFeed = useMemo(
    () => (words ? merged(activityHappenings(activity.events, openedAt, words), withSources(feed, activity.events)) : feed),
    [words, activity.events, openedAt, feed],
  );

  if (!received) return <Notice>Reading the knowledge base…</Notice>;
  if ("error" in received) return <Notice>{received.error}</Notice>;

  const kb = received.knowledgeBase;
  const show = (other: Page, tab: Tab = "read", part?: ShownPart) => {
    const target = other.name === "flow" ? { ...other, ...(tab === "check" && { tab }), ...part } : other;
    setChosen(target);
    setVisit((was) => was + 1);
    host.savePage(other);
  };
  const askToMap = () => askAgent({ kind: "map", title: "Map the app with an agent", prompt: writePrompt() });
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

  if (page.name === "changes") {
    return (
      <ChangesPage
        app={kb.repo.name}
        changes={git && (git.flows === null ? null : toChanges(kb, git.recent, git.uncommitted))}
        search={search}
        actions={{
          openOverview,
          openFlow,
          checkByHand: (other) => show({ name: "flow", flow: other }, "check"),
          openCommit: (sha, files) => host.post({ type: "openCommit", sha, files }),
          openUncommitted: (file) => host.post({ type: "openUncommitted", file }),
        }}
      />
    );
  }

  const flow = page.name === "flow" ? toFlow(kb, page.flow, changes) : undefined;
  if (!flow) {
    const overview = toOverview(kb, newFlows);
    if (overview.written === 0 && overview.toWrite === 0) return <Notice>No Flow is written yet.</Notice>;
    const live = liveWork(agentWork(activity.events, activity.sessions, now), overview, words!, activity.mapping);
    return (
      <OverviewPage
        overview={overview}
        feed={allFeed}
        live={live}
        openAreas={openAreas}
        search={search}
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
          checkInTerminal: () => host.post({ type: "openTerminal", command: checkCommand }),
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

function Notice({ children }: { children: string }) {
  return (
    <main className="notice">
      <p>{children}</p>
    </main>
  );
}
