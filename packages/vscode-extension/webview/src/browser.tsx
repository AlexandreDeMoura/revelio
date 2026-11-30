// The local browser uses the same pages and stylesheet as the VS Code webview.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { browserHost, type BrowserDetail } from "./browser-host";
import "./styles.css";
import "./browser.css";

const themes = ["dark", "light", "system"] as const;
type Theme = typeof themes[number];
function savedTheme(): Theme {
  try {
    return themes.find(theme => theme === localStorage.getItem("revelio-theme")) ?? "dark";
  } catch { return "dark"; }
}

function BrowserView() {
  const [detail, showDetail] = useState<BrowserDetail>();
  const [host] = useState(() => browserHost(showDetail));
  const [theme, setTheme] = useState(savedTheme);
  useLayoutEffect(() => {
    const system = matchMedia("(prefers-color-scheme: light)");
    const apply = () => { document.documentElement.dataset.theme = theme === "system" ? (system.matches ? "light" : "dark") : theme; };
    apply();
    system.addEventListener("change", apply);
    try { localStorage.setItem("revelio-theme", theme); } catch { /* preferences are optional */ }
    return () => system.removeEventListener("change", apply);
  }, [theme]);
  return <>
    <App host={host} />
    <footer className="browser-preferences">
      <label>Theme <select value={theme} onChange={event => setTheme(event.target.value as Theme)}>
        {themes.map(option => <option key={option} value={option}>{option[0]!.toUpperCase() + option.slice(1)}</option>)}
      </select></label>
    </footer>
    {detail && <Detail view={detail} close={() => showDetail(undefined)} />}
  </>;
}

function Detail({ view, close }: { view: BrowserDetail; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const mark = useRef<HTMLElement>(null);
  const [copyStatus, setCopyStatus] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
    mark.current?.scrollIntoView({ block: "center" });
    setCopyStatus("");
    return () => view.onHandoff?.(false);
  }, [view]);
  const lines = view.line && view.text.split("\n");
  return <dialog ref={dialog} className="browser-detail" aria-labelledby="detail-title" onClose={close}>
    <header><h2 id="detail-title">{view.title}</h2>
      <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>Close</button>
    </header>
    {view.warning && <p>{view.warning}</p>}
    <pre tabIndex={0} className={view.copy ? "prompt" : undefined}>{lines ? <>{lines.slice(0, view.line! - 1).map(line => line + "\n").join("")}<mark ref={mark}>{lines[view.line! - 1] || " "}</mark>{"\n" + lines.slice(view.line).join("\n")}</> : view.text}</pre>
    {(view.copy || view.links) && <footer>
      {view.links?.map(link => <a key={link.url} className="link" href={link.url} onClick={() => view.onHandoff?.(true)}>{link.label}</a>)}
      {view.copy && <button className="secondary-button" onClick={async () => {
        try { await navigator.clipboard.writeText(view.text); setCopyStatus("Copied"); view.onHandoff?.(true); }
        catch { setCopyStatus("Select the text above to copy it."); }
      }}>Copy text</button>}
      <span role="status">{copyStatus}</span>
    </footer>}
  </dialog>;
}

createRoot(document.getElementById("root")!).render(<BrowserView />);
