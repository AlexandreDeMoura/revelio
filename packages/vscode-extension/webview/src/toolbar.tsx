// The bar along the top of every page: where the page is, then the search, Overview and Changes.
// The search opens "Go to a Flow or Part" under the bar.
import { useRef, useState, type ReactNode } from "react";
import { GoTo, type Search } from "./go-to";
import { GitBranch, Grid, Search as SearchIcon } from "./icons";

export function Toolbar({
  crumbs,
  onOverview,
  onChanges,
  search,
  children,
}: {
  crumbs: ReactNode;
  // Opens the Overview. Without it, the page is the Overview.
  onOverview?: () => void;
  // Opens Changes. Without it, the page is Changes.
  onChanges?: () => void;
  // What "Go to a Flow or Part" finds and opens. Without it, the bar has no search.
  search?: Search;
  // The page's own buttons, after Changes.
  children?: ReactNode;
}) {
  const [searching, setSearching] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);
  const close = () => {
    setSearching(false);
    searchButton.current?.focus();
  };

  return (
    <div className="toolbar">
      <nav aria-label="Where you are" className="crumbs">
        {crumbs}
      </nav>
      <div className="toolbar-actions">
        {search && (
          <button
            ref={searchButton}
            type="button"
            className="icon-button"
            aria-label="Go to a Flow or Part"
            title="Go to a Flow or Part"
            aria-expanded={searching}
            aria-haspopup="dialog"
            onClick={() => setSearching((was) => !was)}
          >
            <SearchIcon />
          </button>
        )}
        <PageLink onOpen={onOverview}>
          <Grid />
          Overview
        </PageLink>
        <PageLink onOpen={onChanges}>
          <GitBranch />
          Changes
        </PageLink>
        {children}
      </div>
      {search && searching && <GoTo search={search} trigger={searchButton} onClose={close} />}
    </div>
  );
}

// A page the toolbar opens: a button, or, with nothing to open, what says the page is the one shown.
function PageLink({ onOpen, children }: { onOpen?: () => void; children: ReactNode }) {
  return !onOpen ? (
    <span className="toolbar-link current" aria-current="page">
      {children}
    </span>
  ) : (
    <button type="button" className="toolbar-link" onClick={onOpen}>
      {children}
    </button>
  );
}
