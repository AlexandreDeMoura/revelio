// Bug or Feature?: the Builder judges one Case at a time, in Sections, and finds them again in the
// Casebook. Also its band on the Overview.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import type { Casebook, CasebookState } from "../../../../src/case.js";
import { CasePage, UnreadableList, UnreadableNotice, type CaseActions } from "./case-page";
import type { Search } from "./go-to";
import type { AskAgent } from "./handoff-dialog";
import type { Handoff, Page } from "./host";
import { AppIcon, ArrowRight, Chat, ChevronRight, Scale } from "./icons";
import { plural } from "./text";
import { currency, entryOf, moment, newCases, rulingLabel, type CurrentCase, type Unreadable } from "./to-cases";
import { Toolbar } from "./toolbar";
import type { Filter, Review } from "./use-review";
import { useKeys } from "./use-keys";

// The pages of Bug or Feature?: the review, the Casebook, and a Case opened from it.
export type CasesPage = Extract<Page, { name: "cases" | "casebook" | "case" }>;
export const isCasesPage = (page: Page): page is CasesPage => page.name === "cases" || page.name === "casebook" || page.name === "case";

const NOWHERE = "Rulings are kept with your app’s git history: this folder needs a git repo with at least one commit.";

// What the Builder did with the Cases, for the Overview and the pages.
type Count = { all: number; undecided: number };
function countOf(casebook: Casebook): Count {
  const entries = Object.values(casebook);
  return { all: entries.length, undecided: entries.filter(({ ruling }) => !ruling).length };
}
const ofThem = ({ undecided }: Count) => (undecided ? `, ${undecided} of them Undecided` : "");

export type BugOrFeatureProps = {
  page: CasesPage;
  app: string;
  cases: CurrentCase[];
  // The Flags that give no Case, and the Flow files that cannot be read.
  unreadable: Unreadable[];
  // Whether the app has a knowledge base.
  mapped: boolean;
  // Undefined until the extension has sent it.
  casebook: CasebookState | undefined;
  review: Review;
  hasFlow: (flow: string) => boolean;
  search?: Search;
  now: number;
  actions: {
    show(page: Page): void;
    openAnchor(at: string): void;
    openFlowFile(flow: string): void;
    askToMap(): Handoff;
    askAgent: AskAgent;
    // Asks the extension for everything again.
    readAgain(): void;
  };
};

export function BugOrFeature(props: BugOrFeatureProps) {
  const { page, app, search, actions } = props;
  const onBook = page.name === "casebook";
  return (
    <div className="cases-page">
      <Toolbar
        crumbs={<Crumbs app={app} onBook={onBook} show={actions.show} />}
        onOverview={() => actions.show({ name: "overview" })}
        onChanges={() => actions.show({ name: "changes" })}
        search={search}
      />
      <Content {...props} />
    </div>
  );
}

function Crumbs({ app, onBook, show }: { app: string; onBook: boolean; show: (page: Page) => void }) {
  return (
    <>
      <button type="button" className="crumb" onClick={() => show({ name: "overview" })}>
        <AppIcon />
        {app}
      </button>
      <ChevronRight size={14} className="crumb-sep" />
      {onBook ? (
        <>
          <button type="button" className="crumb" onClick={() => show({ name: "cases" })}>Bug or Feature?</button>
          <ChevronRight size={14} className="crumb-sep" />
          <span className="crumb" aria-current="page">Casebook</span>
        </>
      ) : (
        <span className="crumb" aria-current="page">Bug or Feature?</span>
      )}
    </>
  );
}

function Content(props: BugOrFeatureProps) {
  const { page, casebook, review, cases, unreadable, app, mapped, hasFlow, now, actions } = props;
  const fresh = newCases(cases, review.cases);
  const { section } = review;
  const count = countOf(review.cases);
  const openBook = () => {
    review.setBookFrom("cases");
    actions.show({ name: "casebook" });
  };
  // Where the Casebook closes to stays as it was.
  const backToBook = () => actions.show({ name: "casebook" });
  const opened = page.name === "case" ? entryOf(review.cases, page.flag) : undefined;
  const starts = page.name === "cases" && casebook?.kind === "kept" && !section && fresh.length > 0;
  useLayoutEffect(() => {
    if (starts) review.startFirst(fresh);
  }, [starts]);

  if (!casebook || starts) return <Reading />;
  if (casebook.kind === "nowhere")
    return <State title="There is nowhere to keep your Rulings yet" text={NOWHERE} actions={[]} show={actions.show} />;
  if (casebook.kind === "unreadable")
    return (
      <State
        alert
        title="Revelio couldn’t read your Casebook"
        text="No Case can be ruled until it can be read. Revelio never writes over it."
        detail={<p className="mono">{casebook.file}: {casebook.detail}</p>}
        actions={[<ReadAgain key="read" onClick={actions.readAgain} />]}
        show={actions.show}
      />
    );

  if (page.name === "casebook")
    return (
      <CasebookPage
        app={app} casebook={review.cases} cases={cases} unreadable={unreadable} filter={review.filter} setFilter={review.setFilter} now={now}
        open={(flag) => actions.show({ name: "case", flag })}
        close={() => actions.show({ name: review.bookFrom })}
      />
    );

  const caseActions = (id: string, seen: CurrentCase["seen"], ruledAt: string | undefined, next: () => void): CaseActions => ({
    setDraft: (part) => review.setDraft(id, part),
    rule: (ruling) => review.rule(id, seen, ruling),
    decideLater: () => {
      review.decideLater(id, seen);
      next();
    },
    undo: () => review.undoRuling(id),
    ruleAgain: () => review.ruleAgain(id),
    keepRuling: () => review.keepRuling(id),
    keepPrompt: (prompt) => review.followUp(id, ruledAt, { prompt }),
    handOver: (request) =>
      void actions.askAgent(request).then((to) => {
        if (typeof to === "string") review.followUp(id, ruledAt, { handedTo: to });
      }),
    next,
    openCasebook: page.name === "case" ? backToBook : openBook,
    openFlow: (flow, variant) => actions.show({ name: "flow", flow, ...(variant !== undefined && { path: variant }) }),
    openAnchor: actions.openAnchor,
    openFlowFile: actions.openFlowFile,
  });
  const aCase = (id: string, kept: CurrentCase["seen"], next: () => void, position?: { number: number; at: number; settled: boolean[] }) => {
    const entry = entryOf(review.cases, id);
    const seen = cases.find((current) => current.id === id)?.seen ?? entry?.seen ?? kept;
    const state = currency(id, seen, cases, unreadable);
    return (
      <CasePage
        key={id} id={id} app={app} seen={seen} entry={entry} currency={state}
        draft={review.draftOf(id)} again={review.again.includes(id)} canUndo={state === "current" && review.canUndo(id)}
        position={position} bookCount={count.all} hasFlow={hasFlow} unreadable={unreadable} now={now}
        actions={caseActions(id, seen, entry?.date, next)}
      />
    );
  };

  // A Case undone while it was open from the Casebook has left it, and is still shown.
  if (page.name === "case") {
    const kept = opened?.seen ?? cases.find(({ id }) => id === page.flag)?.seen;
    if (kept) return aCase(page.flag, kept, backToBook);
    return (
      <State
        title="This Case is not in your Casebook"
        text="It was undone, and the current Knowledge base has no such Case."
        actions={[<OpenBook key="book" onClick={backToBook} />]} book={backToBook} show={actions.show}
      />
    );
  }

  if (section && section.at < section.cases.length) {
    const { id, seen } = section.cases[section.at]!;
    return aCase(id, seen, review.advance, {
      number: section.number,
      at: section.at,
      settled: section.cases.map((one) => entryOf(review.cases, one.id) !== undefined),
    });
  }
  if (section)
    return (
      <EndOfSection
        number={section.number}
        cases={section.cases.map(({ id, seen }) => ({ title: seen.title, flow: seen.source.flowName, entry: entryOf(review.cases, id) }))}
        waiting={fresh.length} unreadable={unreadable} openFlowFile={actions.openFlowFile}
        next={() => review.startSection(fresh)} openBook={openBook} show={actions.show}
      />
    );

  const book = count.all ? [<OpenBook key="book" onClick={openBook} />] : [];
  if (unreadable.length)
    return (
      <State
        alert
        title="Revelio couldn’t read the Cases"
        text={cannotRead(unreadable)}
        detail={<UnreadableList unreadable={unreadable} openFlowFile={actions.openFlowFile} />}
        actions={[<ReadAgain key="read" onClick={actions.readAgain} />, ...book]}
        note="Your Casebook is safe: it is kept apart from the Knowledge base."
        book={count.all ? openBook : undefined} show={actions.show}
      />
    );
  if (!mapped)
    return (
      <State
        title={`${app} has no Knowledge base yet`}
        text="Bug or Feature? asks you about behaviours the mapper notes while it maps your app. Map it first, and Cases show up here as the mapper finds them."
        actions={[
          <button key="map" type="button" className="primary-button big" onClick={() => void actions.askToMap()}><Chat size={14} />Map it with the agent</button>,
          ...book,
        ]}
        book={count.all ? openBook : undefined} show={actions.show}
      />
    );
  if (!count.all)
    return (
      <State
        title="No Cases to judge yet"
        text={`The mapper hasn’t noted any behaviour for you to judge. As it maps more of ${app}, new Cases show up here.`}
        actions={[<button key="book" type="button" className="secondary-button big" disabled>Casebook <kbd>B</kbd></button>]}
        note="Your Casebook is empty: nothing ruled or put aside yet." show={actions.show}
      />
    );
  return (
    <State
      title="No new Cases"
      text={`You have judged every Case the mapper noted so far. New ones show up here as it maps more of ${app}.`}
      actions={[
        <button key="book" type="button" className="primary-button big" onClick={openBook}>Open the Casebook <kbd>B</kbd></button>,
        ...(count.undecided ? [
          <button key="undecided" type="button" className="secondary-button big" onClick={() => { review.setFilter("undecided"); openBook(); }}>
            See the {count.undecided === 1 ? "Undecided Case" : `${count.undecided} Undecided Cases`}
          </button>,
        ] : []),
      ]}
      note={`Casebook: ${plural(count.all, "Case")}${ofThem(count)}.`}
      book={openBook} show={actions.show}
    />
  );
}

function cannotRead(unreadable: Unreadable[]): string {
  const flags = unreadable.filter(({ detail }) => detail.startsWith("Flag ") || detail.startsWith("`flags`"));
  const flows = new Set(flags.map(({ file }) => file)).size;
  if (flags.length === unreadable.length)
    return flows === 1
      ? `One Flow has ${flags.length === 1 ? "a Flag" : "Flags"} Revelio can’t read, so no new Case can be shown until ${flags.length === 1 ? "it’s" : "they’re"} fixed.`
      : `${flows} Flows have Flags Revelio can’t read, so no new Case can be shown until they’re fixed.`;
  return "Revelio can’t read some of the files that hold the Flags, so no new Case can be shown until they’re fixed.";
}

const ReadAgain = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="primary-button big" onClick={onClick}>Read it again</button>
);
const OpenBook = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="secondary-button big" onClick={onClick}>Casebook <kbd>B</kbd></button>
);

// Before the extension has sent what the page needs.
export function Reading() {
  return (
    <main className="cases">
      <section role="status" aria-labelledby="state-title" className="cases-state">
        <h1 id="state-title">Reading the Knowledge base…</h1>
        <p className="muted">Revelio is gathering the Flags the mapper left in your Flows.</p>
        <div aria-hidden="true" className="cases-skeleton"><span /><span /><span /><span /></div>
      </section>
    </main>
  );
}

function State({ title, text, detail, actions, note, alert = false, book, show }: {
  title: string;
  text: string;
  detail?: ReactNode;
  actions: ReactNode[];
  note?: string;
  alert?: boolean;
  // Opens the Casebook, when B does.
  book?: () => void;
  show: (page: Page) => void;
}) {
  useKeys((key) => {
    if (key !== "b" || !book) return false;
    book();
    return true;
  });
  return (
    <main className="cases">
      <section role={alert ? "alert" : "status"} aria-labelledby="state-title" className="cases-state">
        <h1 id="state-title">{title}</h1>
        <p>{text}</p>
        {detail && <div className="cases-detail">{detail}</div>}
        <div className="cases-actions">
          {actions}
          <button type="button" className="link" onClick={() => show({ name: "overview" })}>Back to the Overview</button>
        </div>
        {note && <p className="muted cases-foot">{note}</p>}
      </section>
    </main>
  );
}

function EndOfSection({ number, cases, waiting, unreadable, openFlowFile, next, openBook, show }: {
  number: number;
  cases: { title: string; flow: string; entry: Casebook[string] | undefined }[];
  // How many new Cases wait.
  waiting: number;
  unreadable: Unreadable[];
  openFlowFile: (flow: string) => void;
  next: () => void;
  openBook: () => void;
  show: (page: Page) => void;
}) {
  useKeys((key) => {
    if (key === "b") openBook();
    else if (key === "n" && waiting) next();
    else return false;
    return true;
  });
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  useLayoutEffect(() => {
    document.documentElement.scrollTop = 0;
  }, []);
  const ruled = cases.filter(({ entry }) => entry?.ruling).length;
  const later = cases.filter(({ entry }) => entry && !entry.ruling).length;
  return (
    <main className="cases">
      <UnreadableNotice unreadable={unreadable} openFlowFile={openFlowFile} />
      <section aria-labelledby="end-title" className="section-end">
        <p className="muted">Section {number} · done</p>
        <h1 id="end-title" ref={title} tabIndex={-1}>A good place to stop</h1>
        <p>
          You ruled {plural(ruled, "Case")}{later ? `, and ${later} ${later === 1 ? "is" : "are"} left to decide later.` : "."}
        </p>
        <ul className="case-list">
          {cases.map((one, i) => (
            <li key={i}>
              <span className="case-list-name"><span>{one.title}</span><span className="muted">{one.flow}</span></span>
              <span>{one.entry?.ruling ? rulingLabel(one.entry.ruling) : one.entry ? "Undecided" : "Not judged"}</span>
            </li>
          ))}
        </ul>
        <p role="status">
          {waiting ? `${plural(waiting, "new Case")} ${waiting === 1 ? "waits" : "wait"} for the next Section.` : "No new Cases left. New ones show up as the mapper notes them."}
        </p>
        <div className="cases-actions">
          {waiting > 0 && <button type="button" className="primary-button big" onClick={next}>Next Section <kbd>N</kbd></button>}
          <OpenBook onClick={openBook} />
          <button type="button" className="link" onClick={() => show({ name: "overview" })}>Back to the Overview</button>
        </div>
      </section>
    </main>
  );
}

const FILTERS: [Filter, string][] = [
  ["all", "All"], ["undecided", "Undecided"], ["bug", "Bug"], ["intended", "Intended"], ["repro", "Need reproduction"], ["split", "Split"],
];

function CasebookPage({ app, casebook, cases, unreadable, filter, setFilter, open, close, now }: {
  app: string;
  casebook: Casebook;
  cases: CurrentCase[];
  unreadable: Unreadable[];
  filter: Filter;
  setFilter: (filter: Filter) => void;
  open: (flag: string) => void;
  close: () => void;
  now: number;
}) {
  useKeys((key) => {
    if (key !== "Escape" && key !== "b") return false;
    close();
    return true;
  });
  const entries = Object.entries(casebook)
    .map(([id, entry]) => ({ id, entry, seen: cases.find((current) => current.id === id)?.seen ?? entry.seen }))
    .sort((a, b) => Date.parse(b.entry.date) - Date.parse(a.entry.date));
  type Entry = (typeof entries)[number];
  const matches = ({ entry }: Entry, by: Filter) => by === "all" || (by === "undecided" ? !entry.ruling : entry.ruling?.kind === by);
  const shown = entries.filter((entry) => matches(entry, filter));
  const groups = [
    { title: "To decide", entries: shown.filter(({ entry }) => !entry.ruling) },
    { title: "Ruled", entries: shown.filter(({ entry }) => entry.ruling) },
  ].filter((group) => group.entries.length);

  return (
    <main className="cases">
      <section aria-labelledby="book-title" className="casebook">
        <div className="casebook-head">
          <div>
            <h1 id="book-title">Casebook</h1>
            <p className="muted">Your Rulings and Undecided Cases for {app}. Kept on this computer, outside the repo, like your QA Results.</p>
          </div>
          <button type="button" className="secondary-button" onClick={close}>Close <kbd>Esc</kbd></button>
        </div>
        {entries.length === 0 ? (
          <div className="casebook-empty">
            <p><strong>Nothing in your Casebook yet</strong></p>
            <p className="muted">Rule a Case, or decide it later, and it lands here with what you saw at the time.</p>
          </div>
        ) : (
          <div role="group" aria-label="Show" className="casebook-filters">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label} <span className="muted">{entries.filter((entry) => matches(entry, key)).length}</span>
              </button>
            ))}
          </div>
        )}
        {entries.length > 0 && !groups.length && <p className="muted casebook-none">No Case here.</p>}
        {groups.map((group) => (
          <div key={group.title} className="casebook-group">
            <h2>{group.title} ({group.entries.length})</h2>
            <ul className="case-list">
              {group.entries.map(({ id, entry, seen }) => {
                const state = currency(id, seen, cases, unreadable);
                return (
                  <li key={id}>
                    <button type="button" className={state === "current" ? "" : "gone"} onClick={() => open(id)}>
                      <span className="case-list-name">
                        <span>{seen.title}</span>
                        <span className="muted">
                          {seen.source.flowName}
                          {state === "gone" && " · no longer in the Knowledge base"}
                          {state === "unreadable" && " · can’t be read now"}
                        </span>
                      </span>
                      <span className="case-list-state">
                        <span className="muted">{entry.ruling ? moment(entry.date, now) : `put aside ${moment(entry.date, now)}`}</span>
                        <span className={`case-chip ${entry.ruling ? "" : "undecided"}`}>{entry.ruling ? rulingLabel(entry.ruling) : "Undecided"}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>
    </main>
  );
}

// Bug or Feature? on the Overview: how many new Cases wait, and the way to the Casebook, which stays
// when none does. Nothing until the extension has sent the Casebook.
export function CasesBand({ casebook, fresh, pressing, under, judge, openBook }: {
  casebook: CasebookState | undefined;
  // How many Cases are new.
  fresh: number;
  // How many of them the mapper does not expect to be low. Only these press the Builder.
  pressing: number;
  // Whether a Section is under way.
  under: boolean;
  judge: () => void;
  openBook: () => void;
}) {
  if (!casebook) return null;
  const count = countOf(casebook.kind === "kept" ? casebook.cases : {});
  const judges = casebook.kind === "kept" && fresh > 0;
  const waits = judges && pressing > 0;
  return (
    <section aria-labelledby="bof-title" className={`cases-band ${waits ? "waits" : ""}`}>
      <Scale size={20} />
      <div className="cases-band-text">
        <h2 id="bof-title">Bug or Feature?</h2>
        <p>{bandText(casebook, fresh, pressing, count)}</p>
      </div>
      <div className="cases-band-actions">
        {judges && (
          <button type="button" className={`${waits ? "primary" : "secondary"}-button big`} onClick={judge}>
            {fresh === 1 ? "Judge it" : fresh > 3 && !under ? "Start a Section" : "Judge them"}
            <ArrowRight size={14} />
          </button>
        )}
        {casebook.kind === "kept" && (
          <button type="button" className={waits ? "link" : "secondary-button big"} onClick={openBook}>Casebook{count.all ? ` (${count.all})` : ""}</button>
        )}
        {casebook.kind === "unreadable" && <button type="button" className="secondary-button big" onClick={judge}>See why</button>}
      </div>
    </section>
  );
}

function bandText(casebook: CasebookState, fresh: number, pressing: number, count: Count): string {
  if (casebook.kind === "nowhere") return NOWHERE;
  if (casebook.kind === "unreadable") return "Revelio couldn’t read your Casebook, so no Case can be ruled.";
  const low = fresh - pressing;
  if (pressing) {
    const asks = `${plural(pressing, "new Case")} ${pressing === 1 ? "waits" : "wait"} for your judgment: is this what your app should do?`;
    return low ? `${asks} ${low} more, which the mapper expects to be low, ${low === 1 ? "comes" : "come"} last.` : asks;
  }
  if (low) return `${plural(low, "new Case")} ${low === 1 ? "waits" : "wait"}, which the mapper expects to be low. Judge ${low === 1 ? "it" : "them"} when you have time.`;
  return count.all
    ? `No new Cases. Your Casebook holds ${plural(count.all, "Case")}${ofThem(count)}.`
    : "No new Cases. They show up here when the mapper notes a behaviour for you to judge.";
}
