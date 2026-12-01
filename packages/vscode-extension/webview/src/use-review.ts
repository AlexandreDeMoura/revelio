// The Builder's review of the Cases, kept while the view is open and they go from page to page: the
// Section they are in, what they chose on a Case so far, and the Rulings they can undo.
import { useEffect, useRef, useState } from "react";
import { changedAt, type Case, type Casebook, type CasebookEntry, type CasebookState, type FollowUp, type Judgment, type Ruling } from "../../../../src/case.js";
import type { Host } from "./host";
import { entryOf, takeSection, type CurrentCase } from "./to-cases";

// Its Cases as they were when it started, and the one shown. Past the last one, the Section is closed.
export type Section = { number: number; cases: CurrentCase[]; at: number };

// What the Builder chose on a Case before it makes a Ruling.
export type Draft = { howBad: boolean; a?: Judgment; b?: Judgment; condition: string };
const NO_DRAFT: Draft = { howBad: false, condition: "" };

export type Filter = "all" | "undecided" | Ruling["kind"];

type Session = {
  section?: Section;
  drafts: Record<string, Draft>;
  // For each Case ruled since the view opened: the entry before, and the date of the Ruling.
  undo: Record<string, { before: CasebookEntry | null; date: string }>;
  // The Cases with a Ruling that the Builder rules again.
  again: string[];
  filter: Filter;
  // Where the Builder opened the Casebook from.
  bookFrom: "cases" | "overview";
};
const fresh = (): Session => ({ drafts: {}, undo: {}, again: [], filter: "all", bookFrom: "cases" });

function without<T>(record: Record<string, T>, id: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([other]) => other !== id));
}
const own = <T,>(record: Record<string, T>, id: string): T | undefined => (Object.hasOwn(record, id) ? record[id] : undefined);

function nextSection(last: Section | undefined, waiting: CurrentCase[]): Section | undefined {
  const cases = takeSection(waiting);
  return cases.length ? { number: (last?.number ?? 0) + 1, cases, at: 0 } : last;
}

export type Review = ReturnType<typeof useReview>;

export function useReview(
  host: Host,
  root: string,
  casebook: CasebookState | undefined,
  setCasebook: (state: CasebookState) => void,
) {
  const [session, setSession] = useState(fresh);
  const reviewed = useRef(root);
  useEffect(() => {
    if (reviewed.current !== root) setSession(fresh());
    reviewed.current = root;
  }, [root]);
  const change = (part: Partial<Session> | ((was: Session) => Partial<Session>)) =>
    setSession((was) => ({ ...was, ...(typeof part === "function" ? part(was) : part) }));
  const cases: Casebook = casebook?.kind === "kept" ? casebook.cases : {};
  // A prompt is handed over long after the page that asked was shown.
  const latest = useRef(cases);
  latest.current = cases;

  // Shows the change at once, before the extension sends the Casebook again.
  const keep = (id: string, entry: CasebookEntry | null) => {
    latest.current = { ...without(latest.current, id), ...(entry && Object.fromEntries([[id, entry]])) };
    setCasebook({ kind: "kept", cases: latest.current });
  };
  // When the entry of a Case last changed, for the extension to refuse a change that has not seen it.
  const seenAt = (id: string) => {
    const entry = entryOf(latest.current, id);
    return entry ? changedAt(entry) : null;
  };
  const settle = (id: string) => (was: Session) => ({ drafts: without(was.drafts, id), again: was.again.filter((other) => other !== id) });
  const judge = (id: string, seen: Case, ruling?: Ruling): CasebookEntry | undefined => {
    if (casebook?.kind !== "kept") return undefined;
    const entry: CasebookEntry = { seen, date: new Date().toISOString(), ...(ruling && { ruling }) };
    host.post({ type: "judgeCase", flag: id, entry, was: seenAt(id) });
    keep(id, entry);
    return entry;
  };
  // A Ruling another window changed since is not this one's to undo.
  const undoable = (id: string) => {
    const kept = own(session.undo, id);
    return kept && entryOf(cases, id)?.date === kept.date ? kept : undefined;
  };

  return {
    ...session,
    cases,
    // Starts one when there is none yet.
    startFirst: (waiting: CurrentCase[]) => change(({ section }) => ({ section: section ?? nextSection(undefined, waiting) })),
    startSection: (waiting: CurrentCase[]) => change(({ section }) => ({ section: nextSection(section, waiting) })),
    advance: () => change(({ section }) => (section ? { section: { ...section, at: section.at + 1 } } : {})),
    draftOf: (id: string) => own(session.drafts, id) ?? NO_DRAFT,
    setDraft: (id: string, part: Partial<Draft>) =>
      change((was) => ({ drafts: { ...without(was.drafts, id), ...Object.fromEntries([[id, { ...(own(was.drafts, id) ?? NO_DRAFT), ...part }]]) } })),
    rule: (id: string, seen: Case, ruling: Ruling) => {
      const before = entryOf(cases, id) ?? null;
      const entry = judge(id, seen, ruling);
      if (!entry) return;
      change((was) => ({ ...settle(id)(was), undo: { ...without(was.undo, id), ...Object.fromEntries([[id, { before, date: entry.date }]]) } }));
    },
    decideLater: (id: string, seen: Case) => {
      if (judge(id, seen)) change(settle(id));
    },
    canUndo: (id: string) => undoable(id) !== undefined,
    undoRuling: (id: string) => {
      const kept = undoable(id);
      if (!kept) return;
      host.post({ type: "undoCase", flag: id, to: kept.before, was: seenAt(id) });
      keep(id, kept.before);
      change((was) => ({ ...settle(id)(was), undo: without(was.undo, id) }));
    },
    // Keeps what the Builder did after the Ruling made at `ruledAt`, unless it is no longer the one
    // kept. Answers when the entry changed.
    followUp: (id: string, ruledAt: string | undefined, part: Omit<FollowUp, "date">): string | undefined => {
      const entry = entryOf(latest.current, id);
      if (!entry || entry.date !== ruledAt) return undefined;
      const { prompt, handedTo } = { ...entry.followUp, ...part };
      const followUp: FollowUp = { date: new Date().toISOString(), ...(prompt !== undefined && { prompt }), ...(handedTo && { handedTo }) };
      host.post({ type: "followUpCase", flag: id, followUp, was: changedAt(entry) });
      keep(id, { ...entry, followUp });
      return followUp.date;
    },
    ruleAgain: (id: string) => change((was) => ({ again: [...was.again, id] })),
    keepRuling: (id: string) => change(settle(id)),
    setFilter: (filter: Filter) => change({ filter }),
    setBookFrom: (bookFrom: Session["bookFrom"]) => change({ bookFrom }),
  };
}
