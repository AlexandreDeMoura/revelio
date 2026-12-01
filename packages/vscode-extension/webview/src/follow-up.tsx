// What a ruled Case leads to: a prompt to hand to an agent, with what it would add to the Flow when
// the Ruling is to record, or what to try by hand. Nothing is sent from here.
import { useEffect, useRef, useState, type RefObject } from "react";
import { changedAt, type Case, type CasebookEntry, type Ruling } from "../../../../src/case.js";
import { handedWords, type HandoffKind } from "../../../../src/view/handoff.js";
import type { HandoffRequest } from "./handoff-dialog";
import { Chat, Check } from "./icons";
import { asCondition } from "./to-cases";
import { addition, defectStory, fineStory, followUpPrompt } from "./to-follow-up";

export type FollowUpActions = {
  // Keeps the prompt as the Builder edited it, or Revelio's own with undefined. Answers when the
  // entry changed, if it did.
  keepPrompt(prompt: string | undefined): string | undefined;
  // Asks where the prompt goes, and keeps where it went.
  handOver(request: HandoffRequest): void;
};

type Words = { title: string; about: string; prompt?: { label: string; ask: string; kind: HandoffKind } };
const words: Record<Ruling["kind"], Words> = {
  bug: {
    title: "Ask an agent for a fix plan",
    about: "A plan, not a change: the code stays as it is",
    prompt: { label: "The prompt", ask: "Ask an agent for a fix plan", kind: "plan" },
  },
  intended: {
    title: "Record it in the Flow",
    about: "Why it does this, written down for the next reader",
    prompt: { label: "The prompt to record it", ask: "Ask an agent to record it", kind: "record" },
  },
  split: {
    title: "Record the condition in the Flow",
    about: "When it’s fine, and when it’s a defect",
    prompt: { label: "The prompt to record it", ask: "Ask an agent to record it", kind: "record" },
  },
  repro: { title: "Try it yourself", about: "Then rule it again" },
};

export function FollowUp({ app, id, seen, entry, ruling, current, heading, actions }: {
  app: string;
  id: string;
  seen: Case;
  entry: CasebookEntry;
  ruling: Ruling;
  // Whether the Knowledge base still has the Case. If not, there is only something to read.
  current: boolean;
  heading: RefObject<HTMLHeadingElement | null>;
  actions: FollowUpActions;
}) {
  const { title, about, prompt } = words[ruling.kind];
  // The situations the Ruling is on: those the Builder saw.
  const judged = entry.seen.two_contexts;
  const revelios = followUpPrompt({ app, id, seen, ruling, judged });
  const added = addition(seen, ruling, judged);
  return (
    <section aria-labelledby="follow-title" className="follow-up">
      <div className="follow-up-head">
        <h2 id="follow-title" ref={heading} tabIndex={-1}>{title}</h2>
        {(current || ruling.kind !== "repro") && <span className="muted">{about}</span>}
      </div>
      {ruling.kind === "repro" && <Reproduction repro={seen.drafts.repro} current={current} />}
      {ruling.kind === "split" && (
        <div className="follow-up-box">
          <p>It’s a defect when {asCondition(ruling.condition)}.</p>
          {judged && <p className="muted">Fine in “{judged[fineStory(ruling)].title}”. A defect in “{judged[defectStory(ruling)].title}”.</p>}
        </div>
      )}
      {added && (
        <figure className="follow-up-add">
          <figcaption className="muted">
            <span>Would add to: {added.where}</span>
            <span className="suggested">
              {!current ? "As it was saved" : entry.followUp?.handedTo ? "Suggested · handed over" : "Suggested · not in the Flow yet"}
            </span>
          </figcaption>
          <p>
            <span aria-hidden="true">+</span>
            <span><span className="sr-only">Would add: </span>{added.text}</span>
          </p>
        </figure>
      )}
      {prompt && revelios !== undefined && (
        <Prompt {...prompt} revelios={revelios} entry={entry} current={current} actions={actions} />
      )}
    </section>
  );
}

function Reproduction({ repro, current }: { repro: Case["drafts"]["repro"]; current: boolean }) {
  return (
    <>
      <ol className="case-steps">
        {repro.steps.map((step, i) => <li key={i}><span aria-hidden="true">{i + 1}.</span><span>{step}</span></li>)}
      </ol>
      <div className="follow-up-box">
        <p className="muted"><strong>Look for</strong></p>
        <p>{repro.observe}</p>
      </div>
      {current && <p className="muted follow-up-note">When you have tried it, open this Case from the Casebook and rule it again.</p>}
    </>
  );
}

// How long the Builder pauses before what they typed is kept, in ms.
const PAUSE_MS = 500;

function Prompt({ label, ask, kind, revelios, entry, current, actions }: {
  label: string;
  ask: string;
  kind: HandoffKind;
  // The prompt Revelio wrote from the Case.
  revelios: string;
  entry: CasebookEntry;
  current: boolean;
  actions: FollowUpActions;
}) {
  const { prompt: kept, handedTo } = entry.followUp ?? {};
  const field = useRef<HTMLTextAreaElement>(null);
  // What the Builder types, until they leave the field.
  const [typed, setTyped] = useState<string>();
  const shown = typed ?? kept ?? revelios;

  // The changes made here. Any other is another window's, and takes the place of what is typed.
  const version = changedAt(entry);
  const own = useRef(new Set([version]));
  useEffect(() => {
    if (!own.current.has(version)) setTyped(undefined);
    own.current.add(version);
  }, [version]);

  const keep = (text: string) => {
    const prompt = text === revelios ? undefined : text;
    const at = prompt === kept ? undefined : actions.keepPrompt(prompt);
    if (at !== undefined) own.current.add(at);
  };
  const keepTyped = () => {
    if (typed !== undefined) keep(typed);
  };
  useEffect(() => {
    if (typed === undefined) return;
    const pause = setTimeout(keepTyped, PAUSE_MS);
    return () => clearTimeout(pause);
  }, [typed]);
  const onLeave = useRef(keepTyped);
  onLeave.current = keepTyped;
  useEffect(() => () => onLeave.current(), []);

  return (
    <>
      <label className="follow-up-prompt">
        <span className="follow-up-label muted">
          <strong>{label}</strong>
          <span>{current ? "You can edit it here" : "As it was saved"}</span>
        </span>
        <textarea
          ref={field}
          rows={9}
          readOnly={!current}
          value={shown}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={() => {
            keepTyped();
            setTyped(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !event.nativeEvent.isComposing) event.currentTarget.blur();
          }}
        />
      </label>
      {handedTo && (
        <p role="status" className="follow-up-handed">
          <Check size={16} />
          <span><strong>Handed over.</strong> {handedWords[handedTo]}</span>
        </p>
      )}
      {current && (
        <div className="follow-up-actions">
          <button
            type="button"
            className={handedTo ? "secondary-button big" : "primary-button big"}
            disabled={!shown.trim()}
            onClick={() => {
              keepTyped();
              actions.handOver({ kind, title: ask, prompt: shown });
            }}
          >
            <Chat size={14} />
            {handedTo ? "Hand it over again" : `${ask}…`}
          </button>
          {shown !== revelios && (
            <button
              type="button"
              className="link"
              onClick={() => {
                keep(revelios);
                setTyped(undefined);
                field.current?.focus();
              }}
            >
              Go back to Revelio’s prompt
            </button>
          )}
          <span className="muted">Nothing is sent: you read it in the agent and send it yourself.</span>
        </div>
      )}
    </>
  );
}
