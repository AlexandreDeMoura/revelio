// The Overview of an app with no Flow and no Flow to write. It offers to map the app, then follows
// the first mapping: the agent reads the code, then the Builder picks one of the Areas it found. Once
// the agent lists the Flows of an Area, the Overview takes its place.
import { useRef, type ReactNode, type RefObject } from "react";
import { agentAt, handedToMapWords } from "../../../../src/view/handoff.js";
import type { LiveWork } from "./activity";
import type { Happening } from "./happening-now";
import { useHanded, whenHanded, type Handed, type Handoff } from "./host";
import { Chat, Check, Terminal } from "./icons";
import { HappeningNow, OverviewCrumbs, reducedMotion, useNow } from "./overview-page";
import { plural } from "./text";
import { installCommand } from "./to-overview";
import { Toolbar } from "./toolbar";

export type NothingMappedActions = {
  openChanges(): void;
  // Hands an agent /map-the-app, for the Builder to send.
  askToMap(): Handoff;
  // Installs Revelio in the app, in the terminal, in `folder` of `packageFolders`.
  install(folder: string): void;
  // Opens a terminal in the app's folder.
  openTerminal(): void;
};

// "reading": the agent maps and has found no Area yet. "areas": the Mapping record names Areas.
type Stage = "empty" | "reading" | "areas";

export function NothingMappedPage({
  app,
  installed = true,
  packageFolders = [""],
  areas,
  live,
  areaPicked,
  handedTo,
  feed,
  now,
  cases,
  actions,
}: {
  app: string;
  // Whether Revelio is installed in the app. Until then, the agent has no skill to map it with.
  installed?: boolean;
  // Where Revelio can install: the folders with a package.json, from the app's root. The app's
  // root alone ("") when it has one, and none when no folder has one.
  packageFolders?: string[];
  // The names of the Areas in the Mapping record.
  areas: string[];
  // What the agent does while it maps the app. Undefined while it does not.
  live?: LiveWork;
  // Whether the agent said which Area it works on.
  areaPicked: boolean;
  // Where the Builder last handed the mapping, even once the agent started. False when they did not.
  handedTo: Handed;
  // What happened since the view opened, the newest first.
  feed: Happening[];
  // Now, in ms. Without it, the page reads the clock again every few seconds.
  now?: number;
  // Bug or Feature?, when the Casebook holds Cases of this app.
  cases?: ReactNode;
  actions: NothingMappedActions;
}) {
  const ticking = useNow(feed.length > 0);
  const how = useRef<HTMLElement>(null);
  const stage: Stage = areas.length > 0 ? "areas" : live ? "reading" : "empty";
  const showHow = () => {
    how.current?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "nearest" });
    how.current?.focus({ preventScroll: true });
  };

  return (
    <div className="overview-page">
      <Toolbar onChanges={actions.openChanges} crumbs={<OverviewCrumbs app={app} />} />
      <main className="overview">
        <header className="overview-header">
          <div className="overview-title">
            <p className="overview-eyebrow">Your app, in plain words</p>
            <h1>{app}</h1>
            <p className="overview-summary">{headline(stage, areas.length)}</p>
          </div>
        </header>
        {cases}
        <section aria-labelledby="start-title" className={`start-card ${stage === "empty" ? "" : "started"}`}>
          {/* Stays there at every stage, so that a prompt just handed over still shows if the stage goes back. */}
          {stage === "empty" && !installed && <Install app={app} folders={packageFolders} onShowHow={showHow} actions={actions} />}
          <Start app={app} working={live !== undefined} hidden={stage !== "empty" || !installed} onShowHow={showHow} askToMap={actions.askToMap} />
          {stage !== "empty" && <UnderWay areas={areas} live={live} handedTo={handedTo} />}
        </section>
        <HowItGoes section={how} now={underWay(stage, areaPicked)} agentsTurn={live !== undefined && !live.waiting} />
        {stage !== "empty" && (
          <div className="start-feed">
            <HappeningNow feed={feed} now={now ?? ticking} />
          </div>
        )}
        {stage !== "areas" && <AreasToCome />}
      </main>
    </div>
  );
}

function headline(stage: Stage, areas: number): string {
  if (stage === "empty") return "Nothing is mapped yet.";
  if (stage === "reading") return "Mapping has started. Nothing is written yet.";
  return `${plural(areas, "Area")} found. No Flow is written yet.`;
}

// Which step of How it goes is under way. None before the mapping.
function underWay(stage: Stage, areaPicked: boolean): number | undefined {
  if (stage === "empty") return undefined;
  if (stage === "reading") return 0;
  return areaPicked ? 2 : 1;
}

// What installing Revelio adds to the app, and the buttons that do it in the terminal: in the app's
// folder, in each folder of the app with a package.json when its own folder has none, or none
// until the app has a package.json.
function Install({ app, folders, onShowHow, actions }: {
  app: string;
  folders: string[];
  onShowHow: () => void;
  actions: Pick<NothingMappedActions, "install" | "openTerminal">;
}) {
  const here = folders.includes("");
  const showHow = (
    <button type="button" className="link" onClick={onShowHow}>
      How mapping works
    </button>
  );

  return (
    <div className="start">
      <h2 id="start-title">Install Revelio in {app}</h2>
      <p>
        Revelio adds skills and hooks to your app, so that Claude Code or Codex can write its Knowledge base and keep it true as
        the code changes. The terminal lists the files it wrote, for you to commit.
      </p>
      {here ? (
        <>
          <div className="start-actions">
            <button type="button" className="primary-button" onClick={() => actions.install("")}>
              <Terminal />
              Install it in the terminal
            </button>
            {showHow}
          </div>
          <p className="start-foot muted">
            Runs <code>{installCommand}</code> in this folder. It needs Node 20 or later, a git repo and a <code>package.json</code>.
          </p>
        </>
      ) : folders.length > 0 ? (
        <>
          <p>
            {app} has no <code>package.json</code> in this folder. Install Revelio in a folder of {app} that has one. Revelio
            still maps all of {app}.
          </p>
          <div className="start-actions">
            {folders.map((folder) => (
              <button key={folder} type="button" className="primary-button" onClick={() => actions.install(folder)}>
                <Terminal />
                Install it in {folder}/
              </button>
            ))}
            {showHow}
          </div>
          <p className="start-foot muted">
            Runs <code>{installCommand}</code> in the folder you pick. It needs Node 20 or later and a git repo.
          </p>
        </>
      ) : (
        <>
          <p>
            {app} has no <code>package.json</code>. Revelio installs in a folder that has one. To add one, run{" "}
            <code>npm init -y</code> in this folder. Then this card offers the install.
          </p>
          <div className="start-actions">
            <button type="button" className="primary-button" onClick={actions.openTerminal}>
              <Terminal />
              Open a terminal here
            </button>
            {showHow}
          </div>
        </>
      )}
    </div>
  );
}

// What mapping is, and the button that hands it to an agent. Just after, where the prompt is.
function Start({ app, working, hidden, onShowHow, askToMap }: {
  app: string;
  working: boolean;
  hidden: boolean;
  onShowHow: () => void;
  askToMap: () => Handoff;
}) {
  const [handed, setHanded] = useHanded(working);
  if (hidden) return null;

  return (
    <div className="start">
      <h2 id="start-title">Map {app} with an agent</h2>
      <p>
        An agent reads your code and writes down, in plain words, what people do in your app and where each step lives in the
        code. You pick where it starts, read here what it wrote, and ask it to change what reads wrong. Everything lands in{" "}
        <code>knowledge-base/</code>, and this page fills in as soon as it’s saved.
      </p>
      {handed ? (
        <p role="status" className="start-handed">
          <Check />
          <span>{handed === true ? "Handed to the agent: send it from the chat to start mapping." : handedToMapWords[handed]}</span>
        </p>
      ) : (
        <>
          <div className="start-actions">
            <button type="button" className="primary-button" onClick={() => whenHanded(askToMap(), setHanded)}>
              <Chat />
              Map it with the agent
            </button>
            <button type="button" className="link" onClick={onShowHow}>
              How mapping works
            </button>
          </div>
          <p className="start-foot muted">Works with Claude Code or Codex. You read the prompt and send it yourself.</p>
        </>
      )}
    </div>
  );
}

// What the agent does now, or that it is the Builder's turn, then the Areas found.
function UnderWay({ areas, live, handedTo }: { areas: string[]; live?: LiveWork; handedTo: Handed }) {
  const at = typeof handedTo === "string" ? agentAt[handedTo] : undefined;
  const where = at?.where ?? "your agent";
  const one = areas.length === 1;

  return (
    <>
      <div role="status" className={`overview-status ${live && !live.waiting ? "mapping" : "waiting"}`}>
        <span className="overview-status-dot" aria-hidden="true" />
        <h2 id="start-title">{live ? (live.waiting ? "Waiting for you" : "Mapping now") : "Your turn"}</h2>
        <span className="muted">{live ? live.text : one ? `Say yes to the Area in ${where}.` : `Pick the Area to start with in ${where}.`}</span>
      </div>
      <div className="start-under-way">
        {areas.length === 0 ? (
          <p>
            {at ? `${at.agent} is reading your code, ${at.inIt}.` : "The agent is reading your code."} You can keep working: this
            page updates by itself.
          </p>
        ) : (
          <>
            <p>
              The agent found {plural(areas.length, "Area")}: {one ? "a region" : "the regions"} of your app you’d name in
              conversation.
              {!live &&
                (one
                  ? ` Say yes to it in ${where}, or correct it there: the agent then writes the first Flows.`
                  : ` Pick the one to start with in ${where}, and correct any that reads wrong: the agent then writes the first Flows.`)}
            </p>
            <ul aria-label="Areas found" className="start-areas">
              {areas.map((name, i) => (
                <li key={i}>
                  <span className="mark to-write" />
                  <span className="start-area-name">{name}</span>
                  <span className="muted">No Flow listed yet</span>
                </li>
              ))}
            </ul>
            <p className="start-foot muted">
              The agent keeps track in <code>knowledge-base/mapping-record.md</code> until the mapping is done. As soon as it lists
              the Flows of an Area, this page becomes your Overview.
            </p>
          </>
        )}
      </div>
    </>
  );
}

const STEPS = [
  {
    title: "The agent reads your code",
    text: "Every page, endpoint, scheduled job and incoming event, to see what your app does.",
  },
  {
    title: "You pick an Area",
    text: "The regions of your app you’d name in conversation, like Checkout or Settings. It’s the one thing the agent asks you.",
  },
  {
    title: "The agent writes its first Flows",
    text: "Up to five, without stopping, and they show here as they are saved. Read them, try them by hand, then ask the agent to change what reads wrong. A Flow is one thing someone does in your app, from what starts it to what they see at the end. The rest comes over later sessions.",
  },
];

// The mapping in three steps: those done, and the one under way with whose turn it is.
function HowItGoes({ section, now, agentsTurn }: { section: RefObject<HTMLElement | null>; now?: number; agentsTurn: boolean }) {
  return (
    <section ref={section} tabIndex={-1} aria-labelledby="how-title" className={`how ${now === undefined ? "" : "started"}`}>
      <h2 id="how-title">How it goes</h2>
      <ol>
        {STEPS.map(({ title, text }, i) => {
          const state = now === undefined || i > now ? "next" : i < now ? "done" : "now";
          return (
            <li key={title} className={state} aria-current={state === "now" ? "step" : undefined}>
              <span className="how-rail" aria-hidden="true">
                <span className="how-number">{state === "done" ? <Check size={12} /> : i + 1}</span>
                {i < STEPS.length - 1 && <span className="how-line" />}
              </span>
              <div className="how-text">
                <p className="how-heading">
                  <span className="how-title">{title}</span>
                  {state !== "next" && (
                    <span className="how-tag">{state === "done" ? "Done" : agentsTurn ? "Now: the agent" : "Now: your turn"}</span>
                  )}
                </p>
                <p className="muted">{text}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// Where the Areas will show.
function AreasToCome() {
  return (
    <section aria-labelledby="to-come-title" className="to-come">
      <div className="to-come-title">
        <h2 id="to-come-title">Areas</h2>
        <span className="muted">None yet</span>
      </div>
      <div aria-hidden="true" className="to-come-rows">
        {[1, 2, 3].map((row) => (
          <div key={row}>
            <span className="mark to-write" />
            <span className="to-come-name" />
            <span className="to-come-count" />
          </div>
        ))}
      </div>
      <p className="muted">Your app’s Areas and Flows will show here, and fill in while the agent writes them.</p>
    </section>
  );
}
