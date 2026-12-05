// One Case: how the Builder gets there and the moment to judge, then the question, then, once it
// is ruled, what to do next and what the knowledge base says. The mapper's reason and its evidence show only then.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Case, CasebookEntry, Judgment, Ruling, Severity } from "../../../../src/case.js";
import { FollowUp, type FollowUpActions } from "./follow-up";
import { ArrowLeft, ArrowRight, Book, Check, ChevronRight, Cross, Flag, Info } from "./icons";
import { asCondition, day, moment, placeOf, rulingLabel, type Currency, type Unreadable } from "./to-cases";
import type { Draft } from "./use-review";
import { useKeys } from "./use-keys";

export type CaseActions = FollowUpActions & {
  setDraft(part: Partial<Draft>): void;
  rule(ruling: Ruling): void;
  decideLater(): void;
  undo(): void;
  ruleAgain(): void;
  // Leaves the saved Ruling as it is.
  keepRuling(): void;
  next(): void;
  openCasebook(): void;
  // Opens a Flow on one of its paths.
  openFlow(flow: string, variant?: string): void;
  openAnchor(at: string): void;
  openFlowFile(flow: string): void;
};

export function CasePage({ id, app, seen, entry, currency, draft, again, canUndo, position, bookCount, hasFlow, unreadable, now, actions }: {
  id: string;
  app: string;
  seen: Case;
  // What the Casebook holds of it.
  entry?: CasebookEntry;
  currency: Currency;
  draft: Draft;
  // Whether the Builder rules it again.
  again: boolean;
  canUndo: boolean;
  // Where it is in its Section: which of its Cases are settled, and the one shown. Without it, the
  // Case was opened from the Casebook.
  position?: { number: number; at: number; settled: boolean[] };
  bookCount: number;
  hasFlow: (flow: string) => boolean;
  unreadable: Unreadable[];
  now: number;
  actions: CaseActions;
}) {
  const ruling = entry?.ruling;
  const judging = currency === "current" && (!ruling || again);
  const two = seen.two_contexts;
  const { howBad, a, b } = draft;
  const condition = draft.condition.trim();
  const same = a !== undefined && a === b ? a : undefined;
  const split = a !== undefined && b !== undefined && a !== b;
  const ruleSplit = () => {
    if (split && condition) actions.rule({ kind: "split", a, b, condition });
  };
  const confirm = () => {
    if (same === "fine") actions.rule({ kind: "intended" });
    else if (same === "defect") actions.setDraft({ howBad: true });
    else ruleSplit();
  };
  const toggle = (story: "a" | "b", judgment: Judgment) => actions.setDraft({ [story]: draft[story] === judgment ? undefined : judgment });

  useKeys((key, target) => {
    if (key === "b") return done(actions.openCasebook);
    if (!judging) {
      if (key === "u" && canUndo) return done(actions.undo);
      if (key === "n") return done(actions.next);
      return false;
    }
    if (key === "Escape" && howBad) return done(() => actions.setDraft({ howBad: false }));
    if (key === "Escape" && again) return done(actions.keepRuling);
    if (key === "d" && !again) return done(actions.decideLater);
    if (howBad) {
      const severity = SEVERITIES.find((one) => one.key === key);
      return severity ? done(() => actions.rule({ kind: "bug", severity: severity.value })) : false;
    }
    if (two) {
      const judged = ({ 1: ["a", "fine"], 2: ["a", "defect"], 3: ["b", "fine"], 4: ["b", "defect"] } as const)[key];
      if (judged) return done(() => toggle(judged[0], judged[1]));
      // On another control, Enter is that control's.
      const free = !target?.closest("button, a, summary") || target.closest(".story") !== null;
      if (key === "Enter" && free && (same || split)) return done(confirm);
      return false;
    }
    if (key === "1") return done(() => actions.setDraft({ howBad: true }));
    if (key === "2") return done(() => actions.rule({ kind: "intended" }));
    if (key === "3") return done(() => actions.rule({ kind: "repro" }));
    return false;
  });

  const phase = judging ? (howBad ? "how bad" : "judge") : "ruled";
  const title = useRef<HTMLHeadingElement>(null);
  const section = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [id]);
  // The question answered goes away with the control that had the focus, so the focus follows.
  const shown = useRef<string>(undefined);
  useEffect(() => {
    const before = shown.current;
    shown.current = `${id}:${phase}`;
    if (before === shown.current) return;
    const to = before?.startsWith(`${id}:`) ? section.current : title.current;
    to?.focus({ preventScroll: true });
  }, [id, phase]);

  return (
    <>
      <main className="cases">
        <UnreadableNotice unreadable={unreadable} openFlowFile={actions.openFlowFile} />
        <div className="case-top">
          {position ? (
            <Position {...position} />
          ) : (
            <button type="button" className="link with-icon" onClick={actions.openCasebook}>
              <ArrowLeft size={14} />
              Opened from the Casebook
            </button>
          )}
          <button type="button" className="case-book" onClick={actions.openCasebook}>
            <Book />
            Casebook <span className="muted">{bookCount}</span> <kbd>B</kbd>
          </button>
        </div>

        <h1 ref={title} tabIndex={-1} className="case-title">{seen.title}</h1>
        <p className="case-source">
          <span>From the Flow “{seen.source.flowName}”</span>
          {!judging && ruling && <SourceDetail seen={seen} hasFlow={hasFlow} now={now} openFlow={actions.openFlow} />}
          {!judging && ruling && <span className="case-chip">Ruled · {rulingLabel(ruling)}</span>}
          {entry && !ruling && <span className="case-chip undecided">Undecided · since {day(entry.date, now)}</span>}
        </p>

        {currency !== "current" && (
          <p role="note" className="case-note">
            <Info />
            <span>{notCurrent(currency, entry, now)}</span>
          </p>
        )}
        {judging && again && ruling && (
          <p className="case-again muted">You ruled it {rulingLabel(ruling)} {onDay(entry.date, now)}. Rule it again.</p>
        )}

        <section aria-labelledby="walk-title" className="walkthrough">
          <h2 id="walk-title">How you get there</h2>
          <Steps steps={seen.walkthrough.steps} />
          <div className="walkthrough-moment">
            <ArrowRight size={18} />
            <p><span className="sr-only">The moment: </span>{seen.walkthrough.moment}</p>
          </div>
        </section>

        {judging && !howBad && !two && <Options app={app} heading={section} actions={actions} />}
        {judging && howBad && <HowBad app={app} heading={section} actions={actions} />}
        {judging && !howBad && two && (
          <TwoContexts two={two} draft={draft} heading={section} toggle={toggle} confirm={confirm} same={same} split={split} actions={actions} />
        )}
        {!judging && ruling && (
          <>
            <FollowUp
              key={entry.date} app={app} id={id} seen={seen} entry={entry} ruling={ruling}
              current={currency === "current"} heading={section} actions={actions}
            />
            <KnowledgeBaseSays seen={seen} hasFlow={hasFlow} now={now} actions={actions} />
          </>
        )}
      </main>

      <div className="case-bar">
        <div>
          {judging ? (
            <div className="case-bar-state">
              {again ? (
                <button type="button" className="secondary-button plain" onClick={howBad ? () => actions.setDraft({ howBad: false }) : actions.keepRuling}>
                  {howBad ? "Back" : "Keep my Ruling"} <kbd>Esc</kbd>
                </button>
              ) : (
                <button type="button" className="secondary-button plain" onClick={actions.decideLater}>
                  Decide later <kbd>D</kbd>
                </button>
              )}
              <span className="muted">{hint(again, howBad, two !== undefined)}</span>
            </div>
          ) : (
            <>
              <div role="status" className="case-bar-state">
                <span className="muted">{barLabel(currency, entry, now)}</span>
                <strong>{ruling ? rulingLabel(ruling) : entry ? "Undecided" : "Not judged"}</strong>
                {canUndo && <button type="button" className="link with-icon" onClick={actions.undo}>Undo <kbd>U</kbd></button>}
                {!canUndo && ruling && currency === "current" && <button type="button" className="link" onClick={actions.ruleAgain}>Rule it again</button>}
                {currency !== "current" && <span className="muted">{ruling ? "Can’t be ruled again" : "Can’t be ruled"}</span>}
              </div>
              <button type="button" className="primary-button big" onClick={actions.next}>
                {nextLabel(position)} <kbd>N</kbd>
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function done(action: () => void): true {
  action();
  return true;
}

function nextLabel(position?: { at: number; settled: boolean[] }): string {
  if (!position) return "Back to the Casebook";
  return position.at === position.settled.length - 1 ? "Close the Section" : "Next Case";
}

function hint(again: boolean, howBad: boolean, two: boolean): string {
  if (howBad) return `Esc goes back to the ${two ? "two situations" : "three options"}.`;
  return again ? "Your Ruling stays until the new one is complete." : "Puts it in your Casebook, undecided, with nothing revealed.";
}

function barLabel(currency: Currency, entry: CasebookEntry | undefined, now: number): string {
  if (!entry) return "This Case";
  if (!entry.ruling) return `Put aside ${moment(entry.date, now)}`;
  return currency === "current" ? "Your Ruling" : `Ruled ${moment(entry.date, now)}`;
}

function notCurrent(currency: Currency, entry: CasebookEntry | undefined, now: number): string {
  const copy = entry ? ` You are reading the copy saved ${onDay(entry.date, now)}.` : "";
  return currency === "unreadable"
    ? `Revelio can’t read this Case’s Flag now.${copy} It can’t take a ${entry?.ruling ? "new " : ""}Ruling until it can.`
    : `This Case is no longer in the current Knowledge base: the behaviour was fixed, changed or documented, or another branch is checked out.${copy} It can’t take a ${entry?.ruling ? "new " : ""}Ruling.`;
}

function onDay(date: string, now: number): string {
  const said = day(date, now);
  return said === "today" ? said : `on ${said}`;
}

function Position({ number, at, settled }: { number: number; at: number; settled: boolean[] }) {
  const text = `Section ${number} · Case ${at + 1} of ${settled.length}`;
  return (
    <div className="case-position">
      <span className="muted">{text}</span>
      <span aria-hidden="true" className="case-segments">
        {settled.map((is, i) => <span key={i} className={`${is ? "settled" : ""} ${i === at ? "current" : ""}`} />)}
      </span>
    </div>
  );
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="case-steps">
      {steps.map((step, i) => <li key={i}><span aria-hidden="true">{i + 1}.</span><span>{step}</span></li>)}
    </ol>
  );
}

type Heading = RefObject<HTMLHeadingElement | null>;

function Options({ app, heading, actions }: { app: string; heading: Heading; actions: CaseActions }) {
  const options: { key: string; label: string; sub: string; act: () => void }[] = [
    { key: "1", label: "Bug", sub: "It shouldn’t do this", act: () => actions.setDraft({ howBad: true }) },
    { key: "2", label: "Intended", sub: "It does this on purpose", act: () => actions.rule({ kind: "intended" }) },
    { key: "3", label: "Need reproduction", sub: "Not enough to judge yet", act: () => actions.rule({ kind: "repro" }) },
  ];
  return (
    <section aria-labelledby="ask-title" className="case-ask">
      <h2 id="ask-title" ref={heading} tabIndex={-1}>Is this what your app should do?</h2>
      <p className="muted">Judge it as someone using {app}.</p>
      <div role="group" aria-label="Your Ruling" className="case-options">
        {options.map(({ key, label, sub, act }) => (
          <button key={key} type="button" aria-keyshortcuts={key} onClick={act}>
            <span className="case-option-name"><strong>{label}</strong> <kbd>{key}</kbd></span>
            <span className="muted">{sub}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

const SEVERITIES: { key: string; value: Severity; label: string; sub: string }[] = [
  { key: "1", value: "low", label: "Low", sub: "Annoying, with a workaround" },
  { key: "2", value: "medium", label: "Medium", sub: "People get stuck or lose a little work" },
  { key: "3", value: "high", label: "High", sub: "Loses data, money or trust" },
];

function HowBad({ app, heading, actions }: { app: string; heading: Heading; actions: CaseActions }) {
  return (
    <section aria-labelledby="bad-title" className="case-ask">
      <div className="case-ask-head">
        <h2 id="bad-title" ref={heading} tabIndex={-1}>Bug · How bad?</h2>
        <button type="button" className="link with-icon" onClick={() => actions.setDraft({ howBad: false })}>Back <kbd>Esc</kbd></button>
      </div>
      <p className="muted">For the people using {app}.</p>
      <div role="group" aria-label="How bad" className="case-severities">
        {SEVERITIES.map(({ key, value, label, sub }) => (
          <button key={key} type="button" aria-keyshortcuts={key} onClick={() => actions.rule({ kind: "bug", severity: value })}>
            <kbd>{key}</kbd>
            <strong>{label}</strong>
            <span className="muted">{sub}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function TwoContexts({ two, draft, heading, toggle, confirm, same, split, actions }: {
  two: NonNullable<Case["two_contexts"]>;
  draft: Draft;
  heading: Heading;
  toggle: (story: "a" | "b", judgment: Judgment) => void;
  confirm: () => void;
  same?: Judgment;
  split: boolean;
  actions: CaseActions;
}) {
  const ready = draft.condition.trim() !== "";
  return (
    <section aria-labelledby="two-title" className="case-ask">
      <h2 id="two-title" ref={heading} tabIndex={-1}>One behaviour, two situations</h2>
      <p className="case-behavior">{two.behavior}</p>
      <div className="stories">
        {(["a", "b"] as const).map((story, i) => (
          <Story key={story} {...two[story]} judged={draft[story]} keys={[String(i * 2 + 1), String(i * 2 + 2)]} judge={(judgment) => toggle(story, judgment)} />
        ))}
      </div>
      {!same && !split && <p className="case-after-stories muted">Judge both situations. If you judge them the same, Enter confirms it.</p>}
      {same && (
        <div className="case-verdict">
          <span>
            <strong>{same === "fine" ? "Fine" : "A defect"} in both situations.</strong> That rules it {same === "fine" ? "Intended" : "a Bug"}.
          </span>
          <button type="button" className="primary-button big" onClick={confirm}>
            {same === "fine" ? "Rule it Intended" : "Go on: how bad?"} <kbd>Enter</kbd>
          </button>
        </div>
      )}
      {split && (
        <div className="case-verdict split">
          <label>
            <span><strong>A split.</strong> It’s a defect when…</span>
            <input
              type="text"
              value={draft.condition}
              placeholder="Say when it’s a defect, or pick one below"
              onChange={(event) => actions.setDraft({ condition: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing && !event.repeat) {
                  event.preventDefault();
                  confirm();
                }
                if (event.key === "Escape") event.currentTarget.blur();
              }}
            />
          </label>
          <div role="group" aria-label="Suggested conditions" className="conditions">
            {two.conditions.map(asCondition).map((text, i) => (
              <button key={i} type="button" aria-pressed={draft.condition === text} onClick={() => actions.setDraft({ condition: text })}>
                {draft.condition === text && <Check size={12} />}
                {text}
              </button>
            ))}
          </div>
          <div className="case-verdict-go">
            <button type="button" className="primary-button big" disabled={!ready} onClick={confirm}>Rule the split <kbd>Enter</kbd></button>
            <span className="muted">{ready ? "Enter in the field rules it too." : "Pick a suggestion or write your own."}</span>
          </div>
        </div>
      )}
    </section>
  );
}

function Story({ title, text, judged, keys, judge }: {
  title: string;
  text: string;
  judged?: Judgment;
  keys: [string, string];
  judge: (judgment: Judgment) => void;
}) {
  const name = useId();
  return (
    <div role="group" aria-labelledby={name} className={`story ${judged ?? ""}`}>
      <div className="story-head">
        <h3 id={name}>{title}</h3>
        <span role="status" className={judged ? "" : "muted"}>
          {judged === "fine" ? "Judged: fine here" : judged ? "Judged: a defect here" : "Not judged yet"}
        </span>
      </div>
      <p>{text}</p>
      <div className="story-judgments">
        <button type="button" className="fine" aria-pressed={judged === "fine"} aria-keyshortcuts={keys[0]} onClick={() => judge("fine")}>
          {judged === "fine" && <Check size={14} />}
          Fine here <kbd>{keys[0]}</kbd>
        </button>
        <button type="button" className="defect" aria-pressed={judged === "defect"} aria-keyshortcuts={keys[1]} onClick={() => judge("defect")}>
          {judged === "defect" && <Cross size={14} />}
          A defect here <kbd>{keys[1]}</kbd>
        </button>
      </div>
    </div>
  );
}

// A place in a Flow, which opens it while the knowledge base has it.
function Place({ flow, variant, text, hasFlow, openFlow }: {
  flow: string;
  variant?: string;
  text: string;
  hasFlow: (flow: string) => boolean;
  openFlow: CaseActions["openFlow"];
}) {
  return hasFlow(flow) ? <button type="button" className="link" onClick={() => openFlow(flow, variant)}>{text}</button> : <span>{text}</span>;
}

function SourceDetail({ seen: { source, mapped_at }, hasFlow, now, openFlow }: {
  seen: Case;
  hasFlow: (flow: string) => boolean;
  now: number;
  openFlow: CaseActions["openFlow"];
}) {
  const text = source.step === undefined ? "The whole Flow" : `${source.variantName === undefined ? "" : `${source.variantName} › `}Step ${source.step}`;
  return (
    <>
      <span aria-hidden="true">›</span>
      <Place flow={source.flow} variant={source.variant} text={text} hasFlow={hasFlow} openFlow={openFlow} />
      <span>· mapped {day(mapped_at, now)}</span>
    </>
  );
}

function KnowledgeBaseSays({ seen, hasFlow, now, actions }: {
  seen: Case;
  hasFlow: (flow: string) => boolean;
  now: number;
  actions: CaseActions;
}) {
  return (
    <section aria-labelledby="kb-title" className="kb-says">
      <h2 id="kb-title">What the Knowledge base says</h2>
      <div className="kb-why">
        <p className="muted with-icon">
          <Flag size={14} />
          The mapper’s Flag · its opinion, written while mapping {onDay(seen.mapped_at, now)}
        </p>
        <p>{seen.why}</p>
        {seen.severity && <p className="muted">If it is a bug, the mapper expects it to be {seen.severity}.</p>}
      </div>
      <ul className="kb-quotes">
        {seen.quotes.map((quote, i) => (
          <li key={i}>
            <p className="kb-where muted">
              <Place flow={quote.flow} variant={quote.variant} text={placeOf(quote)} hasFlow={hasFlow} openFlow={actions.openFlow} />
              <span>· {quote.field}</span>
              {quote.flow !== seen.source.flow && <span className="kb-chip">another Flow</span>}
            </p>
            <p>“{quote.quote}”</p>
            {quote.note && <p className="muted kb-note">Note: {quote.note}</p>}
          </li>
        ))}
        {seen.missing.map((missing) => (
          <li key={missing} className="kb-missing">
            <p className="muted">Not found in the Knowledge base: {missing}.</p>
          </li>
        ))}
      </ul>
      {seen.parts.length > 0 && <Parts parts={seen.parts} openAnchor={actions.openAnchor} />}
    </section>
  );
}

function Parts({ parts, openAnchor }: { parts: Case["parts"]; openAnchor: (at: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="kb-parts">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronRight size={14} className={open ? "turned" : ""} />
        <strong>{parts.length === 1 ? "The Part behind it" : `The ${parts.length} Parts behind it`}</strong>
        <span className="muted">and where they live in the code</span>
      </button>
      {open && parts.map((part) => (
        <div key={part.id} className="kb-part">
          <h3>{part.name}</h3>
          <p>{part.is}</p>
          {part.note && <p className="muted kb-note">Note: {part.note}</p>}
          <ul>
            {part.anchors.map((anchor, i) => (
              <li key={i}>
                <span>{anchor.label}</span>
                <span className="kb-where muted">
                  <span className="kb-chip">{anchor.side === "screen" ? "Screen" : "Backend"}</span>
                  <button type="button" className="link mono" onClick={() => openAnchor(anchor.at)}>{anchor.at}</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// The Flags that give no Case, above those that do.
export function UnreadableNotice({ unreadable, openFlowFile }: { unreadable: Unreadable[]; openFlowFile: (flow: string) => void }): ReactNode {
  if (!unreadable.length) return null;
  return (
    <aside aria-label="Flags Revelio could not read" className="unreadable">
      <p>{unreadable.length === 1 ? "Revelio couldn’t read one Case. It is left out until it’s fixed." : `Revelio couldn’t read ${unreadable.length} Cases. They are left out until they’re fixed.`}</p>
      <UnreadableList unreadable={unreadable} openFlowFile={openFlowFile} />
    </aside>
  );
}

export function UnreadableList({ unreadable, openFlowFile }: { unreadable: Unreadable[]; openFlowFile: (flow: string) => void }) {
  return (
    <ul>
      {unreadable.map(({ file, detail, flow }, i) => (
        <li key={i}>
          <span className="mono">{file}: {detail}</span>
          {flow !== undefined && <button type="button" className="link" onClick={() => openFlowFile(flow)}>Open the file</button>}
        </li>
      ))}
    </ul>
  );
}
