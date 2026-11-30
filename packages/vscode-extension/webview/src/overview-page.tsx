// The Overview: the app in plain words. How many Flows are written and how many are still to
// write, the app as a list, what to map next, and what is happening now in knowledge-base/.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { LiveWork } from "./activity";
import type { Search } from "./go-to";
import type { Happening } from "./happening-now";
import { since } from "./happening-now";
import { AppIcon, Chat, Check, ChevronRight, File, Terminal } from "./icons";
import { newSegments, OverviewList } from "./overview-list";
import { notCommitted, plural } from "./text";
import { checkCommand, type Overview } from "./to-overview";
import { handedWords } from "../../../../src/view/handoff.js";
import { whenHanded, type Handed, type Handoff } from "./host";
import { Toolbar } from "./toolbar";

export type OverviewActions = {
  openFlow(id: string): void;
  openChanges(): void;
  // Opens the Area in the list, or closes it.
  toggleArea(id: string): void;
  // Hands an agent /map-the-app, for the Builder to send.
  askToMap(): Handoff;
  // The same, for the Flow to write with this name.
  askToWrite(flowToWrite: string): Handoff;
  // Opens a terminal that runs the Deterministic Check.
  checkInTerminal(): void;
};

// Happening now shows this many, the newest first.
const FEED_LENGTH = 5;

// How long the toast that says what just happened stays, in ms.
const TOAST_MS = 6_000;

export function OverviewPage({
  overview,
  feed,
  now,
  openAreas,
  live,
  search,
  actions,
}: {
  overview: Overview;
  // What the agent does while it maps the app. Undefined while it does not.
  live?: LiveWork;
  // The ids of the Areas open in the list.
  openAreas: ReadonlySet<string>;
  // What happened since the view opened, the newest first.
  feed: Happening[];
  // Now, in ms. Without it, the page reads the clock again every few seconds.
  now?: number;
  search?: Search;
  actions: OverviewActions;
}) {
  const { app } = overview;
  const ticking = useNow(feed.length > 0);
  const feedSection = useRef<HTMLElement>(null);
  const [toast, hideToast] = useToast(feed.filter((happening) => happening.toast !== false));

  return (
    <div className="overview-page">
      <Toolbar onChanges={actions.openChanges} search={search} crumbs={<OverviewCrumbs app={app} />} />
      <main className="overview">
        <header className="overview-header">
          <div className="overview-title">
            <p className="overview-eyebrow">Your app, in plain words</p>
            <h1>{app}</h1>
            <Summary overview={overview} />
            <Progress written={overview.written} fresh={overview.newFlows} total={overview.written + overview.toWrite} />
          </div>
        </header>

        <section aria-label="Your app, as a list" className="overview-panel">
          <div role="status" className={live ? `overview-status ${live.waiting ? "waiting" : "mapping"}` : "overview-status"}>
            <span className="overview-status-dot" aria-hidden="true" />
            <h2>{live ? (live.waiting ? "Waiting for you" : "Mapping now") : "Live"}</h2>
            <span className="muted">{live ? live.text : "Watching knowledge-base/. Changes show up here the moment they are saved."}</span>
          </div>
          <OverviewList
            overview={overview}
            open={openAreas}
            working={live}
            onToggle={actions.toggleArea}
            onOpenFlow={actions.openFlow}
          />
        </section>

        <div className="overview-cards">
          <WhatToMapNext overview={overview} live={live} actions={actions} />
          <HappeningNow feed={feed} now={now ?? ticking} section={feedSection} />
        </div>
      </main>
      {toast && (
        <button
          type="button"
          className="toast"
          onClick={() => {
            const section = feedSection.current;
            section?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" });
            section?.focus({ preventScroll: true });
            hideToast();
          }}
        >
          <strong>Happening now:</strong>
          <span className="toast-text">
            {toast.happening.text}
            {toast.more > 0 && ` and ${toast.more} more`}
          </span>
          <span className="toast-go">See it</span>
        </button>
      )}
    </div>
  );
}

export function OverviewCrumbs({ app }: { app: string }) {
  return (
    <>
      <span className="crumb">
        <AppIcon />
        {app}
      </span>
      <ChevronRight size={14} className="crumb-sep" />
      <span className="crumb" aria-current="page">
        Overview
      </span>
    </>
  );
}

// The newest of what happened since the page opened, with how many more happened at once, for a
// few seconds. What happened before the page opened, as when it comes back from a Flow page, shows none.
function useToast(feed: Happening[]): [{ happening: Happening; more: number } | undefined, () => void] {
  const seen = useRef(feed[0]);
  const [toast, setToast] = useState<{ happening: Happening; more: number }>();
  useEffect(() => {
    const newest = feed[0];
    if (newest === seen.current) return;
    const before = seen.current ? feed.indexOf(seen.current) : -1;
    seen.current = newest;
    const found = before >= 0 ? before : feed.length;
    if (newest && found > 0) setToast({ happening: newest, more: found - 1 });
  }, [feed]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(undefined), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);
  return [toast, () => setToast(undefined)];
}

export function reducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

// Now, in ms, again every few seconds while `often`, else every minute, so how long ago something was stays true.
export function useNow(often: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), often ? 5_000 : 60_000);
    return () => clearInterval(timer);
  }, [often]);
  return now;
}

function Summary({ overview: { written, toWrite } }: { overview: Overview }) {
  return (
    <p className="overview-summary">
      {written > 0 ? (
        <>
          <strong>
            {written} of {plural(written + toWrite, "Flow")}
          </strong>{" "}
          {written === 1 ? "is" : "are"} written.
        </>
      ) : (
        "No Flow is written yet."
      )}
      {toWrite > 0 && (
        <>
          {" "}
          {written > 0 ? `${toWrite} more` : toWrite} {toWrite === 1 ? "is" : "are"} waiting to be written.
        </>
      )}
    </p>
  );
}

// One segment per Flow: written and committed, then written and new, then to write.
function Progress({ written, fresh, total }: { written: number; fresh: number; total: number }) {
  return (
    <div role="img" aria-label={`${written} of ${plural(total, "Flow")} written${notCommitted(fresh)}`} className="overview-progress">
      {newSegments(written, fresh, total).map((className, i) => (
        <span key={i} className={className} />
      ))}
    </div>
  );
}

function WhatToMapNext({ overview, live, actions }: { overview: Overview; live?: LiveWork; actions: OverviewActions }) {
  const [handed, setHanded] = useState<Handed>(false);
  // Once the agent has started, what was handed to it is done: the button comes back when it stops.
  const working = live !== undefined;
  useEffect(() => {
    if (working) setHanded(false);
  }, [working]);
  const { flowsToWrite, areasLeft } = overview.next;
  const toMap = overview.toWrite > 0;

  return (
    <section aria-labelledby="next-title" className="overview-card">
      <h2 id="next-title">What to map next</h2>
      {toMap ? (
        <ol className="next-list">
          {flowsToWrite.map((entry) => (
            <li key={entry.id}>
              <span className="mark to-write" />
              <span className="next-text">
                <span className="next-name">
                  {entry.name} <span className="muted">· {entry.area}</span>
                </span>
                <span className="muted">
                  {entry.startHere ? `Start here: ${depend(entry.dependents, "a")}` : depend(entry.dependents, "A")}
                </span>
                {entry.startHere && !live && !handed && (
                  <button
                    type="button"
                    className="link ask-write"
                    onClick={() => whenHanded(actions.askToWrite(entry.name), setHanded)}
                  >
                    <Chat size={14} />
                    Write it with the agent
                  </button>
                )}
              </span>
            </li>
          ))}
          {areasLeft.map((left) => (
            <li key={left.area}>
              <span className="mark to-write" />
              <span className="next-text">
                <span className="next-name">
                  {plural(left.toWrite, "Flow")} <span className="muted">· {left.area}</span>
                </span>
                <span className="muted">Still to write.</span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p>Every Flow is written.</p>
      )}
      <div className="next-actions">
        {toMap &&
          (live ? (
            <p className="next-live">
              <span className="live-dot" aria-hidden="true" />
              {live.waiting ? "The agent is waiting for you in the chat." : "The agent is mapping in the chat."}
            </p>
          ) : handed ? (
            <p className="next-handed">
              <Check size={14} />
              {handed === true ? "Handed to the agent: send it from the chat." : handedWords[handed]}
            </p>
          ) : (
            <button
              type="button"
              className="primary-button"
              onClick={() => whenHanded(actions.askToMap(), setHanded)}
            >
              <Chat size={14} />
              Map it with the agent
            </button>
          ))}
        <button type="button" className="secondary-button" onClick={actions.checkInTerminal}>
          <Terminal size={14} />
          Check it in the terminal
        </button>
      </div>
      <p className="next-foot muted">
        {toMap && (
          <>
            The agent uses the <code>map-the-app</code> skill.{" "}
          </>
        )}
        The terminal runs <code>{checkCommand}</code>.
      </p>
    </section>
  );
}

// "a written Flow already depends on it.", "3 written Flows already depend on it.", starting with `a`.
function depend(dependents: number, a: "a" | "A"): string {
  return dependents === 1 ? `${a} written Flow already depends on it.` : `${dependents} written Flows already depend on it.`;
}

export function HappeningNow({ feed, now, section }: { feed: Happening[]; now: number; section?: RefObject<HTMLElement | null> }) {
  return (
    <section ref={section} tabIndex={-1} aria-labelledby="feed-title" className="overview-card">
      <h2 id="feed-title" className="feed-title">
        Happening now
        <span className="muted">watching knowledge-base/</span>
      </h2>
      {feed.length === 0 ? (
        <p className="muted">
          Nothing has changed since you opened this view. When the agent or the terminal saves a Flow, it shows up here at once.
        </p>
      ) : (
        <ul aria-live="polite" className="feed">
          {feed.slice(0, FEED_LENGTH).map((happening, i) => (
            <li key={`${happening.at}-${i}`} className={i === 0 ? "newest" : ""}>
              <Source source={happening.source} />
              <span className="feed-text">{happening.text}</span>
              <span className="feed-when muted">{since(happening.at, now)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Where an entry of Happening now comes from, as an icon with its words for a screen reader.
function Source({ source }: { source: Happening["source"] }) {
  const [Icon, label] = source === "agent" ? [Chat, "In the chat"] : source === "terminal" ? [Terminal, "In a terminal"] : [File, "In knowledge-base/"];
  return (
    <span role="img" aria-label={label} title={label} className="feed-source muted">
      <Icon size={14} />
    </span>
  );
}
