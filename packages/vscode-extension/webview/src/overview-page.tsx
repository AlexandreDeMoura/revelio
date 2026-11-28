// The Overview: the app in plain words. How many Flows are written and how many are still to
// write, and every Area with its Flows, each of which opens its Flow page.
//
// The map or the list (packages/vscode-extension/docs/plans/overview-map-and-list.md) takes the
// place of the Areas. The toolbar's search and Changes do nothing yet: they wait for the Changes page.
import { useState } from "react";
import { AppIcon, ChevronRight, FlowMark, ToWriteMark } from "./icons";
import { plural } from "./text";
import type { Overview, OverviewArea } from "./to-overview";
import { Toolbar } from "./toolbar";

export type OverviewActions = {
  openFlow(id: string): void;
};

export function OverviewPage({ overview, actions }: { overview: Overview; actions: OverviewActions }) {
  const { app, written, toWrite } = overview;

  return (
    <div className="overview-page">
      <Toolbar
        crumbs={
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
        }
      />
      <main className="overview">
        <header className="overview-header">
          <p className="overview-eyebrow">Your app, in plain words</p>
          <h1>{app}</h1>
          <p className="overview-summary">
            {written > 0 ? (
              <>
                <strong>{plural(written, "Flow")}</strong> {written === 1 ? "is" : "are"} written.
              </>
            ) : (
              "No Flow is written yet."
            )}
            {toWrite > 0 && (
              <>
                {" "}
                <strong>{written > 0 ? `${toWrite} more` : toWrite}</strong> {toWrite === 1 ? "is" : "are"} waiting to be written.
              </>
            )}
          </p>
          <Progress written={written} total={written + toWrite} />
        </header>

        <Areas overview={overview} onOpenFlow={actions.openFlow} />
      </main>
    </div>
  );
}

// One segment per Flow, written or to write.
function Progress({ written, total }: { written: number; total: number }) {
  return (
    <div role="img" aria-label={`${written} of ${plural(total, "Flow")} written`} className="overview-progress">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i < written ? "written" : ""} />
      ))}
    </div>
  );
}

function Areas({ overview, onOpenFlow }: { overview: Overview; onOpenFlow: (id: string) => void }) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setClosed((was) => {
      const now = new Set(was);
      if (!now.delete(id)) now.add(id);
      return now;
    });
  const { areas } = overview;

  return (
    <section aria-labelledby="areas-title" className="overview-areas">
      <div className="overview-areas-head">
        <h2 id="areas-title">Areas</h2>
        <span className="muted">
          {plural(areas.length, "Area")} · {plural(overview.written + overview.toWrite, "Flow")}
        </span>
      </div>
      {areas.map((area) => (
        <AreaRow key={area.id} area={area} open={!closed.has(area.id)} onToggle={() => toggle(area.id)} onOpenFlow={onOpenFlow} />
      ))}
    </section>
  );
}

function AreaRow({
  area,
  open,
  onToggle,
  onOpenFlow,
}: {
  area: OverviewArea;
  open: boolean;
  onToggle: () => void;
  onOpenFlow: (id: string) => void;
}) {
  const toWrite = area.toWrite.length;
  const meta = toWrite > 0 ? `${area.flows.length} written · ${toWrite} to write` : `${area.flows.length} written`;
  return (
    <div className="overview-area">
      <button type="button" className="overview-area-toggle" aria-expanded={open} onClick={onToggle}>
        <ChevronRight className="chevron muted" />
        <span className="overview-area-name">{area.name}</span>
        <span className="overview-area-meta">{meta}</span>
      </button>
      {open && (area.flows.length > 0 || toWrite > 0) && (
        <ul className="overview-flows">
          {area.flows.map((flow) => (
            <li key={flow.id}>
              <button type="button" className="overview-flow" onClick={() => onOpenFlow(flow.id)}>
                <FlowMark size={14} className="muted" />
                <span className="overview-flow-name">{flow.name}</span>
                <span className="overview-flow-actor">{flow.actor}</span>
                <ChevronRight size={14} className="muted" />
              </button>
            </li>
          ))}
          {toWrite > 0 && (
            <li className="overview-flow to-write">
              <ToWriteMark size={14} />
              <span>{plural(toWrite, "Flow")} still to write</span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
