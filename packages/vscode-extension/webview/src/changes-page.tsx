import type { Search } from "./go-to";
import { AppIcon, ArrowRight, ChevronRight } from "./icons";
import { plural } from "./text";
import type { ChangedFlow, Changes, CommitGroup } from "./to-changes";
import { Toolbar } from "./toolbar";

export type ChangesActions = {
  openOverview(): void;
  openFlow(id: string): void;
  // Opens the Flow on Check by hand.
  checkByHand(id: string): void;
  // Shows what the commit changed in these files, from the app's root: in every file it changed when none is given.
  openCommit(sha: string, files: string[]): void;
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
            <p className="changes-lead">The latest 30 commits that changed a Flow file.</p>
          </div>
        </header>

        {changes === undefined ? (
          <p className="changes-notice">Reading what git says…</p>
        ) : changes === null ? (
          <p className="changes-notice">Git could not be read, so no change can show here.</p>
        ) : changes.length ? (
          <ol className="timeline">
            {changes.map(commit => <Commit key={commit.sha} commit={commit} actions={actions} />)}
          </ol>
        ) : (
          <p className="changes-notice">No commit has changed a Flow file yet.</p>
        )}
      </main>
    </div>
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
            {flow.available && (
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
            )}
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
