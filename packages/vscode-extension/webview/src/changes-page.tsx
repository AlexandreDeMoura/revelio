// Changes: which Flows changed, the newest first. First the Flows the Builder's work not committed
// yet changed, and why, then the last commits: each commit that changed a Flow with its Flows,
// and each run of commits that changed none folded into one line.
import { Fragment, useState } from "react";
import type { Search } from "./go-to";
import { AppIcon, ArrowRight, ChevronDown, ChevronRight } from "./icons";
import { plural } from "./text";
import type { ChangedFlow, Changes, CommitGroup, QuietGroup, UncommittedFlow } from "./to-changes";
import { Toolbar } from "./toolbar";

// Where the guide says what counts as a change.
export const guideLink = "https://github.com/AlexandreDeMoura/revelio/blob/main/docs/words.md#not-committed";

export type ChangesActions = {
  openOverview(): void;
  openFlow(id: string): void;
  // Opens the Flow on Check by hand.
  checkByHand(id: string): void;
  // Shows what the commit changed in these files, from the app's root: in every file it changed when none is given.
  openCommit(sha: string, files: string[]): void;
  // Shows what is not committed yet in the file, from the app's root.
  openUncommitted(file: string): void;
};

export function ChangesPage({
  app,
  changes,
  search,
  actions,
}: {
  app: string;
  // Undefined until the extension has said what git says, null when git could not be read.
  changes: Changes | null | undefined;
  search?: Search;
  actions: ChangesActions;
}) {
  return (
    <div className="changes-page">
      <Toolbar
        onOverview={actions.openOverview}
        search={search}
        crumbs={
          <>
            <button type="button" className="crumb" onClick={actions.openOverview}>
              <AppIcon />
              {app}
            </button>
            <ChevronRight size={14} className="crumb-sep" />
            <span className="crumb" aria-current="page">
              Changes
            </span>
          </>
        }
      />
      <main className="changes">
        <header className="changes-header">
          <div className="changes-title">
            <h1>Changes</h1>
            <p className="changes-lead">Which Flows changed, newest first.</p>
          </div>
          {changes && <span className="changes-read muted">{whatIsRead(changes.commits)}</span>}
        </header>

        {changes === undefined ? (
          <p className="changes-notice">Reading what git says…</p>
        ) : changes === null ? (
          <p className="changes-notice">Git could not be read, so no change can show here.</p>
        ) : (
          <>
            <ol className="timeline">
              <Uncommitted flows={changes.uncommitted} actions={actions} />
              {changes.groups.map((group) =>
                group.kind === "commit" ? (
                  <Commit key={group.sha} commit={group} actions={actions} />
                ) : (
                  <Quiet key={group.commits[0]!.sha} quiet={group} actions={actions} />
                ),
              )}
            </ol>
            {changes.commits === 0 && <p className="changes-notice">This folder has no commit yet.</p>}
          </>
        )}

        <aside className="changes-foot">
          <strong>What counts as a change.</strong> A Flow changed when the code its Parts point to changed. Rewording the
          Flow doesn't count: nothing changed in the app.{" "}
          <a className="changes-guide" href={guideLink}>
            More in the guide
          </a>
        </aside>
      </main>
    </div>
  );
}

// "Your work not committed, then the last 30 commits".
function whatIsRead(commits: number): string {
  if (commits === 0) return "Your work not committed";
  return `Your work not committed, then the last ${commits === 1 ? "commit" : plural(commits, "commit")}`;
}

function Uncommitted({ flows, actions }: { flows: UncommittedFlow[]; actions: ChangesActions }) {
  return (
    <li className="timeline-entry" aria-labelledby="changes-work">
      <span aria-hidden="true" className="timeline-dot work" />
      <div className="timeline-head">
        <h2 id="changes-work">Your work not committed yet</h2>
        <span className="timeline-meta">{flows.length ? plural(flows.length, "Flow") : "no Flow"}</span>
        <span className="timeline-live muted">
          <span aria-hidden="true" className="timeline-live-dot" />
          Updates each time you save
        </span>
      </div>
      {flows.length ? (
        <>
          <ul className="changed-flows work">
            {flows.map((flow) => (
              <li key={flow.id} className="changed-flow">
                <div className="changed-flow-text">
                  <span className="changed-flow-name">{flow.name}</span>
                  <span className="changed-flow-about">{flow.about}</span>
                  {flow.because.map(({ file, parts }) => (
                    <span key={file} className="changed-because">
                      Because the code of its {parts.length === 1 ? "Part" : "Parts"}{" "}
                      {parts.map((part) => (
                        <Fragment key={part}>
                          <span className="changed-part">{part}</span>{" "}
                        </Fragment>
                      ))}
                      changed in{" "}
                      <button
                        type="button"
                        className="changed-file"
                        aria-label={`Show what changed in ${file}`}
                        onClick={() => actions.openUncommitted(file)}
                      >
                        {file}
                      </button>
                    </span>
                  ))}
                </div>
                <div className="changed-flow-actions">
                  <button
                    type="button"
                    className="primary-button"
                    aria-label={`Check it by hand: ${flow.name}`}
                    onClick={() => actions.checkByHand(flow.id)}
                  >
                    Check it by hand
                  </button>
                  <OpenFlow flow={flow} actions={actions} />
                </div>
              </li>
            ))}
          </ul>
          <p className="changes-hint muted">Check the Flows your work touches before you commit, while the change is still fresh.</p>
        </>
      ) : (
        <p className="timeline-empty">Nothing you changed touches a Flow so far.</p>
      )}
    </li>
  );
}

function Commit({ commit, actions }: { commit: CommitGroup; actions: ChangesActions }) {
  const title = `commit-${commit.sha}`;
  return (
    <li className="timeline-entry" aria-labelledby={title}>
      <span aria-hidden="true" className="timeline-dot commit" />
      <div className="timeline-head">
        <button
          type="button"
          className="timeline-sha"
          aria-label={`Open commit ${commit.short}`}
          title={commit.sha}
          onClick={() => actions.openCommit(commit.sha, commit.files)}
        >
          {commit.short}
        </button>
        <h2 id={title}>{commit.subject}</h2>
        <span className="timeline-meta muted">
          {commit.ago} · {plural(commit.flows.length, "Flow")}
        </span>
      </div>
      <ul className="changed-flows">
        {commit.flows.map((flow) => (
          <li key={flow.id} className="changed-flow">
            <div className="changed-flow-text">
              <span className="changed-flow-name">{flow.name}</span>
              <span className="changed-flow-about">{flow.about}</span>
            </div>
            <div className="changed-flow-actions">
              <button
                type="button"
                className="changed-check"
                aria-label={`Check by hand: ${flow.name}`}
                onClick={() => actions.checkByHand(flow.id)}
              >
                Check by hand
              </button>
              <OpenFlow flow={flow} actions={actions} />
            </div>
          </li>
        ))}
      </ul>
    </li>
  );
}

function OpenFlow({ flow, actions }: { flow: ChangedFlow; actions: ChangesActions }) {
  return (
    <button type="button" className="changed-open" aria-label={`Open ${flow.name}`} onClick={() => actions.openFlow(flow.id)}>
      Open
      <ArrowRight size={14} />
    </button>
  );
}

function Quiet({ quiet, actions }: { quiet: QuietGroup; actions: ChangesActions }) {
  const [open, setOpen] = useState(false);
  const title = `quiet-${quiet.commits[0]!.sha}`;
  return (
    <li className="timeline-entry" aria-labelledby={title}>
      <span aria-hidden="true" className="timeline-dot quiet" />
      <div className="timeline-head">
        <h2 id={title} className="quiet-title">
          {plural(quiet.commits.length, "commit")} changed no Flow
        </h2>
        <span className="timeline-meta muted">{quiet.when}</span>
        <button type="button" className="quiet-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide" : "Show"}
          <ChevronDown size={14} className="chevron" />
        </button>
      </div>
      {open ? (
        <ul className="quiet-commits">
          {quiet.commits.map((commit) => (
            <li key={commit.sha}>
              <button
                type="button"
                className="timeline-sha"
                aria-label={`Open commit ${commit.short}`}
                title={commit.sha}
                onClick={() => actions.openCommit(commit.sha, [])}
              >
                {commit.short}
              </button>
              <span>{commit.subject}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="quiet-subjects muted">{quiet.commits.map((commit) => commit.subject).join(" · ")}</p>
      )}
    </li>
  );
}
