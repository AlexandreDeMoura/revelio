// The bar along the top of every page: where the page is, then the search, Overview and Changes.
// The search does nothing yet: it waits for the page it opens.
import type { ReactNode } from "react";
import { GitBranch, Grid, Search } from "./icons";

export function Toolbar({
  crumbs,
  onOverview,
  onChanges,
  children,
}: {
  crumbs: ReactNode;
  // Opens the Overview. Without it, the page is the Overview.
  onOverview?: () => void;
  // Opens Changes. Without it, the page is Changes.
  onChanges?: () => void;
  // The page's own buttons, after Changes.
  children?: ReactNode;
}) {
  return (
    <div className="toolbar">
      <nav aria-label="Where you are" className="crumbs">
        {crumbs}
      </nav>
      <div className="toolbar-actions">
        <button type="button" className="icon-button" aria-label="Go to a Flow or Part">
          <Search />
        </button>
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
