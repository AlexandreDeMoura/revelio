// "Go to a Flow or Part": the box the toolbar's search opens, under the toolbar, as VS Code's
// Quick Open is. It lists every Flow, then every Part, and keeps only those whose name has what
// is typed. The arrows move, Enter opens, Escape or a click outside closes.
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { useClickAway } from "./click-away";
import { findHits, type Hit, type SearchEntry } from "./to-navigation";

// What the search finds, and what opens what it found.
export type Search = { entries: SearchEntry[]; open(entry: SearchEntry): void };

export function GoTo({
  search,
  trigger,
  onClose,
}: {
  search: Search;
  // The button that opened it: a click on it closes the box, as it does elsewhere.
  trigger: RefObject<Element | null>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const { flows, parts } = useMemo(() => findHits(search.entries, query), [search.entries, query]);
  const hits = [...flows, ...parts];
  const at = Math.min(active, hits.length - 1);
  const optionId = (i: number) => `${id}-${i}`;
  useClickAway([box, trigger], true, onClose);

  // The one Enter opens stays in sight as the arrows move.
  useEffect(() => {
    document.getElementById(optionId(at))?.scrollIntoView?.({ block: "nearest" });
  });

  const go = (hit: Hit | undefined) => {
    if (!hit) return;
    onClose();
    search.open(hit.entry);
  };
  const option = (hit: Hit, i: number) => (
    <div
      key={optionId(i)}
      id={optionId(i)}
      role="option"
      aria-selected={i === at}
      className="go-to-option"
      onPointerMove={() => setActive(i)}
      onClick={() => go(hit)}
    >
      <span className={hit.entry.kind === "flow" ? "mark written" : "part-square"} />
      <span className="go-to-name">
        {hit.before}
        {hit.match && <mark>{hit.match}</mark>}
        {hit.after}
      </span>
      <span className="go-to-where">{hit.entry.where}</span>
    </div>
  );

  return (
    <div ref={box} role="dialog" aria-label="Go to a Flow or Part" className="go-to">
      <input
        role="combobox"
        aria-label="Search Flows and Parts"
        aria-expanded="true"
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={hits.length ? optionId(at) : undefined}
        className="go-to-box"
        placeholder="Go to a Flow or Part, by name"
        autoFocus
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive(Math.min(Math.max(at + step, 0), hits.length - 1));
          } else if (event.key === "Enter") {
            event.preventDefault();
            go(hits[at]);
          } else if (event.key === "Escape") {
            event.stopPropagation();
            onClose();
          }
        }}
      />
      <div id={`${id}-list`} role="listbox" aria-label="Flows and Parts found" className="go-to-list">
        {flows.length > 0 && (
          <div role="group" aria-labelledby={`${id}-flows`}>
            <p id={`${id}-flows`} role="presentation" className="go-to-heading">
              Flows
            </p>
            {flows.map(option)}
          </div>
        )}
        {parts.length > 0 && (
          <div role="group" aria-labelledby={`${id}-parts`}>
            <p id={`${id}-parts`} role="presentation" className="go-to-heading">
              Parts
            </p>
            {parts.map((hit, i) => option(hit, flows.length + i))}
          </div>
        )}
        {hits.length === 0 && (
          <p className="go-to-none">No Flow or Part is called “{query.trim()}”. It may still be waiting to be written.</p>
        )}
      </div>
      <p className="go-to-keys" aria-hidden="true">
        <span>↑ ↓ to move</span>
        <span>Enter to open</span>
        <span>Esc to close</span>
      </p>
    </div>
  );
}
