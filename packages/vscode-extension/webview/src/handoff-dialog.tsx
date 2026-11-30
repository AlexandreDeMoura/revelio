// The pop-up that hands a prompt to an agent: the prompt, as the agent will get it, and where it
// can go. A target that Revelio can tell is missing shows as unavailable, with why. Nothing is
// sent: the Builder reads the prompt in the agent and sends it.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { codexPrompt } from "../../../../src/view/agent-prompt.js";
import {
  handoffTargets,
  type HandoffKind,
  type HandoffTarget,
  type UnavailableTargets,
} from "../../../../src/view/handoff.js";
import type { Handed, Host } from "./host";
import { Copy, Cross, Sidebar, Terminal, Unavailable } from "./icons";

// A prompt for an agent, as Claude Code takes it, and the pop-up's title.
export type HandoffRequest = { kind: HandoffKind; title: string; prompt: string };

// Asks the Builder where the prompt goes. Answers where it went, or false when they cancelled.
export type AskAgent = (request: HandoffRequest) => Promise<Handed>;

// What hands a prompt to an agent, and the pop-up, while it is open.
export function useHandoff(host: Host): { askAgent: AskAgent; dialog: ReactNode } {
  const [open, setOpen] = useState<{ request: HandoffRequest; resolve: (to: Handed) => void }>();
  const askAgent: AskAgent = (request) =>
    host.askAgent ? host.askAgent(request.prompt) : new Promise((resolve) => setOpen({ request, resolve }));
  const close = (to: Handed) => {
    setOpen(undefined);
    open?.resolve(to);
  };
  return { askAgent, dialog: open && <HandoffDialog host={host} request={open.request} onClose={close} /> };
}

type Target = { name: string; what: string; go: string; icon: ReactNode };

const targets: Record<HandoffTarget, Target> = {
  claudeTerm: {
    name: "Claude Code in a terminal",
    what: "Opens VS Code’s terminal running Claude Code, with the prompt typed in.",
    go: "Open Claude Code",
    icon: <Terminal />,
  },
  claudeExt: {
    name: "Claude Code VS Code extension",
    what: "Opens the Claude Code sidebar with the prompt typed in.",
    go: "Open Claude Code",
    icon: <Sidebar />,
  },
  codexTerm: {
    name: "Codex in a terminal",
    what: "Opens VS Code’s terminal running Codex and copies the prompt for you to paste.",
    go: "Open Codex and copy",
    icon: <Terminal />,
  },
  codexExt: {
    name: "Codex VS Code extension",
    what: "Copies the prompt and opens the Codex sidebar for you to paste.",
    go: "Copy and open Codex",
    icon: <Sidebar />,
  },
  copy: {
    name: "Copy the prompt",
    what: "For any agent: paste it yourself.",
    go: "Copy the prompt",
    icon: <Copy />,
  },
};

const subtitles: Record<HandoffKind, string> = {
  map: "Revelio puts the prompt in front of your agent. You read it and send it yourself.",
  write: "Revelio puts the prompt in front of your agent. You read it and send it yourself.",
  part: "Revelio starts the question. You finish it in the agent and send it yourself.",
  qa: "Revelio writes what failed. You read it in the agent and send it yourself.",
};

type Agent = "Claude Code" | "Codex";
const agents: Agent[] = ["Claude Code", "Codex"];

function HandoffDialog({ host, request, onClose }: { host: Host; request: HandoffRequest; onClose: (to: Handed) => void }) {
  const { kind, title, prompt: claudePrompt } = request;
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  // Where a prompt can go, as the extension says. The pop-up shows once it has.
  const [says, setSays] = useState<{ unavailable: UnavailableTargets; last: HandoffTarget | null }>();
  const [picked, setPicked] = useState<HandoffTarget>();
  // The agent a copied prompt is written for.
  const [copyFor, setCopyFor] = useState<Agent>("Claude Code");
  const [handing, setHanding] = useState(false);
  const result = useRef<Handed>(false);

  useEffect(() => {
    const stop = host.onMessage((message) => {
      if (message.type === "handoffTargets") setSays({ unavailable: message.unavailable, last: message.last });
      else if (message.type === "handedOff") {
        setHanding(false);
        if (message.to === null) return;
        result.current = message.to;
        dialog.current?.close();
      }
    });
    host.post({ type: "readHandoffTargets" });
    return stop;
  }, [host]);

  const ready = says !== undefined;
  useEffect(() => {
    if (!ready || dialog.current?.open) return;
    dialog.current?.showModal();
    // The pop-up opens at its top, on the prompt, in a short view too.
    dialog.current?.querySelector<HTMLInputElement>(".handoff-target input:checked")?.focus({ preventScroll: true });
  }, [ready]);
  if (!says) return null;

  const { unavailable } = says;
  const wanted = picked ?? says.last ?? "claudeExt";
  const selected = unavailable[wanted] ? handoffTargets.find((target) => !unavailable[target])! : wanted;
  const agent: Agent = selected === "copy" ? copyFor : selected === "codexTerm" || selected === "codexExt" ? "Codex" : "Claude Code";
  // Only a prompt that names a skill is written otherwise for Codex.
  const usesSkill = codexPrompt(claudePrompt) !== claudePrompt;
  const prompt = agent === "Codex" ? codexPrompt(claudePrompt) : claudePrompt;
  const promptFor =
    selected !== "copy" ? `As ${agent} will get it` : usesSkill ? `Written for ${agent}` : "Same for every agent";

  return (
    <dialog ref={dialog} className="handoff" aria-labelledby={`${id}-title`} onClose={() => onClose(result.current)}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (handing) return;
          setHanding(true);
          host.post({ type: "handOff", target: selected, kind, prompt });
        }}
      >
        <div className="handoff-head">
          <div className="handoff-heading">
            <h2 id={`${id}-title`}>{title}</h2>
            <p className="muted">{subtitles[kind]}</p>
          </div>
          <button type="button" aria-label="Close" className="handoff-close" onClick={() => dialog.current?.close()}>
            <Cross />
          </button>
        </div>

        <div className="handoff-body">
          <div className="handoff-prompt">
            <div className="handoff-prompt-title">
              <span className="handoff-label">The prompt</span>
              <span className="handoff-prompt-for">{promptFor}</span>
            </div>
            <pre tabIndex={0} aria-label="The prompt Revelio will hand over">
              {prompt}
              {kind === "part" && <span className="handoff-question">your question goes here</span>}
            </pre>
            {selected === "copy" && usesSkill && (
              <div role="radiogroup" aria-label="Write the prompt for" className="handoff-copy-for">
                Write it for
                {agents.map((one) => (
                  <label key={one}>
                    <input type="radio" name={`${id}-copy-for`} checked={copyFor === one} onChange={() => setCopyFor(one)} />
                    {one}
                  </label>
                ))}
              </div>
            )}
            {kind === "part" && (
              <p className="muted">Unfinished on purpose: write your question at the end, in the agent, before you send it.</p>
            )}
          </div>

          <fieldset className="handoff-targets">
            <legend className="handoff-label">Where should it go?</legend>
            {handoffTargets.map((target) => {
              const { name, what, icon } = targets[target];
              const off = unavailable[target];
              return (
                <label key={target} className={`handoff-target ${target} ${off ? "unavailable" : ""}`}>
                  <input
                    type="radio"
                    name={`${id}-target`}
                    aria-label={name}
                    aria-describedby={`${id}-${target}`}
                    checked={target === selected}
                    disabled={off !== undefined}
                    onChange={() => setPicked(target)}
                  />
                  <span className="handoff-icon">{icon}</span>
                  <span className="handoff-about" id={`${id}-${target}`}>
                    <span className="handoff-name">{name}</span>
                    <span className="handoff-what">{what}</span>
                    {off && (
                      <span className="handoff-reason">
                        <Unavailable size={13} />
                        <span>
                          {off.reason}
                          {off.link && (
                            <>
                              {" "}
                              <a className="link" href={off.link.url}>
                                {off.link.label}
                              </a>
                            </>
                          )}
                        </span>
                      </span>
                    )}
                  </span>
                  {off ? (
                    <span className="handoff-badge off">Unavailable</span>
                  ) : (
                    target === says.last && <span className="handoff-badge">Last used</span>
                  )}
                </label>
              );
            })}
          </fieldset>
        </div>

        <div className="handoff-foot">
          <span className="handoff-note muted">
            {selected === "copy"
              ? "Nothing opens: you choose where to paste it."
              : "Revelio also copies the prompt, in case nothing opens."}
          </span>
          <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={handing}>
            {targets[selected].go}
          </button>
        </div>
      </form>
    </dialog>
  );
}
