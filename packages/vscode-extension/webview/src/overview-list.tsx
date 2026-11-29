// The Overview as a list: one row per Area, which opens on a click to show its written Flows,
// each of which opens its Flow page, then its Flows to write by name. A written Flow whose file
// is not committed yet is marked as new.
import { ChevronRight } from "./icons";
import { notCommitted, plural } from "./text";
import type { Overview, OverviewArea, OverviewFlow, OverviewFlowToWrite } from "./to-overview";

// At most this many squares for a Flow's Parts: "N Parts" says how many there are.
const PART_SQUARES = 6;

export function OverviewList({
  overview,
  open,
  working,
  onToggle,
  onOpenFlow,
}: {
  overview: Overview;
  // The ids of the Areas open. The others show only their row.
  open: ReadonlySet<string>;
  // While the agent maps: the id of the Area it works in, and of the Flow to write it writes.
  working?: { area?: string; writing?: string };
  onToggle: (area: string) => void;
  onOpenFlow: (id: string) => void;
}) {
  return (
    <>
      {overview.areas.map((area) => (
        <AreaRows
          key={area.id}
          area={area}
          open={open.has(area.id)}
          working={working?.area === area.id}
          writing={working?.writing}
          onToggle={() => onToggle(area.id)}
          onOpenFlow={onOpenFlow}
        />
      ))}
      <ul aria-label="What the marks mean" className="overview-legend">
        <li>
          <span className="mark written" />
          Flow written
        </li>
        <li>
          <span className="mark to-write" />
          Flow still to write
        </li>
        <li>
          <span className="mark written new" />
          New, not committed yet
        </li>
        <li>
          <span className="part-square" />
          Part: the code that makes a Flow work
        </li>
      </ul>
    </>
  );
}

function AreaRows({
  area,
  open,
  working,
  writing,
  onToggle,
  onOpenFlow,
}: {
  area: OverviewArea;
  open: boolean;
  working: boolean;
  writing: string | undefined;
  onToggle: () => void;
  onOpenFlow: (id: string) => void;
}) {
  const written = area.flows.length;
  const fresh = area.flows.filter((flow) => flow.isNew).length;
  const meta = `${written} of ${written + area.toWrite.length} written`;
  return (
    <div className={working ? "list-area working" : "list-area"}>
      <button type="button" className="list-area-toggle" aria-expanded={open} onClick={onToggle}>
        <ChevronRight className="chevron muted" />
        <span className="list-area-name">{area.name}</span>
        <span className="list-area-meta">{meta}</span>
        {working && <span className="working-badge">The agent is working here</span>}
        <span role="img" aria-label={meta + notCommitted(fresh)} className="list-area-bar">
          {newSegments(written, fresh, written + area.toWrite.length).map((className, i) => (
            <span key={i} className={className} />
          ))}
        </span>
      </button>
      {open && written + area.toWrite.length > 0 && (
        <ul className="list-flows">
          {area.flows.map((flow) => (
            <li key={flow.id}>
              <WrittenFlow flow={flow} onOpen={() => onOpenFlow(flow.id)} />
            </li>
          ))}
          {area.toWrite.map((flow) => (
            <li key={flow.id} className={flow.id === writing ? "list-flow writing" : "list-flow"}>
              <FlowToWrite flow={flow} writing={flow.id === writing} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function WrittenFlow({ flow, onOpen }: { flow: OverviewFlow; onOpen: () => void }) {
  const about = [
    flow.actor,
    ...(flow.needs.length ? [`needs ${quoted(flow.needs)} first`] : []),
    ...(flow.neededBy.length ? [`needed before ${quoted(flow.neededBy)}`] : []),
  ].join(" · ");
  return (
    <button type="button" className={flow.isNew ? "list-flow new" : "list-flow"} onClick={onOpen}>
      <span className={flow.isNew ? "mark written new" : "mark written"} />
      <span className="list-flow-text">
        <span className="list-flow-name">
          {flow.name}
          {flow.isNew && <span className="new-badge">New · not committed</span>}
        </span>
        <span className="list-flow-about">{about}</span>
      </span>
      <span className="list-flow-end">
        {flow.parts.length > 0 && (
          <span className="list-flow-parts">
            {flow.parts.slice(0, PART_SQUARES).map((part) => (
              <span key={part} className="part-square" />
            ))}
            <span>{plural(flow.parts.length, "Part")}</span>
          </span>
        )}
        <ChevronRight size={14} className="muted" />
      </span>
    </button>
  );
}

function FlowToWrite({ flow, writing }: { flow: OverviewFlowToWrite; writing: boolean }) {
  const depend =
    flow.dependents === 0
      ? ""
      : flow.dependents === 1
        ? " A written Flow already depends on it."
        : ` ${flow.dependents} written Flows already depend on it.`;
  return (
    <>
      <span className={writing ? "mark to-write writing" : "mark to-write"} />
      <span className="list-flow-text">
        <span className="list-flow-name to-write">
          {flow.name}
          {flow.startHere && <span className="start-here">Start here</span>}
        </span>
        <span className="list-flow-about">{writing ? "Being written by the agent." : `Still to write.${depend}`}</span>
      </span>
    </>
  );
}

// The class of each segment of a bar with one per Flow: the `written` Flows first, with the
// `fresh` ones among them last, then the Flows to write, up to `total`.
export function newSegments(written: number, fresh: number, total: number): string[] {
  return Array.from({ length: total }, (_, i) => (i < written - fresh ? "written" : i < written ? "written new" : ""));
}

// “A”, “A” and “B”, “A”, “B” and 2 others.
function quoted(names: string[]): string {
  const q = (name: string) => `“${name}”`;
  if (names.length === 1) return q(names[0]!);
  if (names.length === 2) return `${q(names[0]!)} and ${q(names[1]!)}`;
  return `${q(names[0]!)}, ${q(names[1]!)} and ${plural(names.length - 2, "other")}`;
}
