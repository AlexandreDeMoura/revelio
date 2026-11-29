import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { agentWork } from "../../src/agent-work";
import type { Activity, FlowChange, KnowledgeBase, QaResult, QaResults } from "../../src/messages";
import { activityHappenings, activityWords, liveWork, merged, withSources } from "./activity";
import { FlowPage, type FlowActions, type FlowLink } from "./flow-page";
import type { Host } from "./host";
import { happenings, type Happening } from "./happening-now";
import { OverviewPage, useNow } from "./overview-page";
import { askPrompt, fixPrompt, flowOrder, toFlow } from "./to-flow";
import { checkCommand, toOverview, writePrompt } from "./to-overview";

// The knowledge base, or why there is none.
type Received = { knowledgeBase: KnowledgeBase } | { error: string } | undefined;

// Happening now keeps this many, the newest first.
const FEED_KEPT = 50;

// The Revelio view: the Overview of the knowledge base the extension sends, or the Flow page of
// one of its Flows, shown again each time the extension sends it. A QA Result the Builder
// records shows at once, before the extension sends the QA Results again. What changed in the
// knowledge base since the view opened is kept for the Overview's Happening now, with what the
// agent and the terminal did since then.
export function App({ host }: { host: Host }) {
  const [received, setReceived] = useState<Received>();
  const [changes, setChanges] = useState<Record<string, FlowChange> | null>();
  // The Flows whose file git sees as new, not committed yet.
  const [newFlows, setNewFlows] = useState<string[]>([]);
  // The Flow shown, or undefined for the Overview.
  const [chosen, setChosen] = useState<string | undefined>(() => host.savedFlow());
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
        setChanges(message.flows);
        setNewFlows(message.newFlows);
      }
      else if (message.type === "qaResults") setQaResults(message.results);
      else if (message.type === "activity") setActivity({ events: message.events, sessions: message.sessions, mapping: message.mapping });
      else setReceived({ error: message.message });
    });
    host.post({ type: "ready" });
    return stop;
  }, [host]);

  const order = received && "knowledgeBase" in received ? flowOrder(received.knowledgeBase) : [];
  // The Flow chosen, while the knowledge base still has it, else the Overview.
  const shown = chosen !== undefined && order.includes(chosen) ? chosen : undefined;
  // A page opens at its top.
  useLayoutEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [shown]);

  const kbShown = received && "knowledgeBase" in received ? received.knowledgeBase : undefined;
  const words = useMemo(() => kbShown && activityWords(kbShown, activity.mapping), [kbShown, activity.mapping]);
  const allFeed = useMemo(
    () => (words ? merged(activityHappenings(activity.events, openedAt, words), withSources(feed, activity.events)) : feed),
    [words, activity.events, openedAt, feed],
  );

  if (!received) return <Notice>Reading the knowledge base…</Notice>;
  if ("error" in received) return <Notice>{received.error}</Notice>;

  const kb = received.knowledgeBase;
  const show = (other: string | undefined) => {
    setChosen(other);
    host.saveFlow(other);
  };
  const openFlow = (other: string) => show(other);
  const flow = shown === undefined ? undefined : toFlow(kb, shown, changes);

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
        actions={{
          openFlow,
          toggleArea: (area) =>
            setOpenAreas((was) => {
              const now = new Set(was);
              if (!now.delete(area)) now.add(area);
              return now;
            }),
          askToMap: () => host.post({ type: "askAgent", prompt: writePrompt() }),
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
    openOverview: () => show(undefined),
    openFlowFile: () => host.post({ type: "openFlowFile", flow: id }),
    openAnchor: (anchor) => host.post({ type: "openAnchor", at: anchor }),
    askAbout: (part) => host.post({ type: "askAgent", prompt: askPrompt(flow, part) }),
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
    askToFix: (path, failed) => host.post({ type: "askAgent", prompt: fixPrompt(flow, path, failed) }),
    openTerminal: () => host.post({ type: "openTerminal" }),
  };

  // Keyed by Flow, so a Part open on one Flow is not open on the next.
  return (
    <FlowPage
      key={id}
      flow={flow}
      actions={actions}
      previous={link(order[at - 1])}
      next={link(order[at + 1])}
      results={qaResults?.[id]}
      recordable={qaResults !== null}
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
