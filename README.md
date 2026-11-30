# Revelio AI

**Understand the app your agent built, without reading its code.**

Revelio keeps a plain-words map of every user flow, the parts of the system each step runs through, and a manual QA script for each path, checked against the code after every change. It is about user flows and manual QA, not a code graph.

Works with local Codex and Claude Code. Revelio was called Fledgy until 0.3.0: `npx revelio-ai init` moves a Fledgy install over.

## What it does

- **It explains your system through its user flows.** Each Flow is told from the side of the person using the app: what they do, what they see, what the system does. Each step names the parts of the system it runs through. You understand the app from how it is used, not from its file tree.
- **It tells you what to test, and what to retest.** Every path has a manual QA script you tick in the web view. Your results are saved with the commit you checked. Changes lists commits that edited a Flow file and lets you open its Manual QA Check.
- **It stays true.** The agent reads the implementation to describe your app and updates those descriptions as it changes the code. Revelio checks that the structure and code references hold together, shows changes since your last QA, and gives you a manual QA script for each described path.

Can the agent misunderstand something? Yes. The automated checks don’t prove the prose correct. I trust today’s coding agents with this work because the process grounds their descriptions in code and puts concrete behavior in front of me to read, question, and try.

## What it won’t do

- Explain or review your code. There are no architecture docs and no code graph.
- Replace your automated tests.
- Serve as your agent’s memory.

## Get started

You need Node 20 or later, Codex or Claude Code, and your app in a git repo with a `package.json`.

In the folder with your app's `package.json`, run:

```sh
npm init revelio
```

or, the same thing, `npm install -D revelio-ai` then `npx revelio-ai init`. With pnpm, yarn or bun, add `revelio-ai` as a dev dependency with that tool, then run `npx revelio-ai init`.

Revelio installs both integrations at the root of your app. Commit the files listed by `init`, along with the `knowledge-base/` they describe.

| Agent | Skills | Hooks | Project instructions |
|---|---|---|---|
| Codex | `.agents/skills/` links to the shared skills | `.codex/hooks.json` | `AGENTS.md` |
| Claude Code | `.claude/skills/` contains the shared skills | `.claude/settings.json` | `CLAUDE.md` |

Open a fresh session at the repo root. **In Codex, trust the project, open `/hooks` and review and trust Revelio’s hooks.** Codex asks for review again when a hook definition changes. [Codex hook trust](https://learn.chatgpt.com/docs/hooks#review-and-trust-hooks)

| What you want to do | Codex | Claude Code |
|---|---|---|
| Start or resume mapping | `$map-the-app` | `/map-the-app` |
| Write a named Flow | `$write-a-flow Share the list` | `/write-a-flow Share the list` |
| Update the Knowledge base after changing code | `$maintain-knowledge-base` | `/maintain-knowledge-base` |

You can also ask either agent in plain words. The first mapping session proposes Areas, asks which one to start with, and writes up to five of its Flows. Read them in the web view or in VS Code, then tell the agent what reads wrong. Both agents use the same Mapping record, so either can continue where the other stopped. After changing the app, the agent updates or writes each affected Flow before finishing the same task. At the end of a turn the Stop hook checks the Knowledge base, saves a Knowledge base version and requests one repair if the Deterministic Check fails.

To read what it writes, run:

```sh
npx revelio-ai view
```

The browser and VS Code share the Overview, Changes, Flow and Part search, and Check by hand. Open an Anchor to read its source, or a commit to read its diff. The browser can open a draft in Codex or Claude Code, or copy it to the clipboard. In VS Code, Revelio can open the Codex sidebar with the prompt on your clipboard. Both views read and record the same QA Results on your computer.

Run each command in the folder with your app's `package.json`:

| Command | What it does |
|---|---|
| `npx revelio-ai view` | Opens the web view of the knowledge base, at http://localhost:4173 |
| `npx revelio-ai check` | Checks the knowledge base's structure and code references |
| `npm init revelio` | Upgrades Revelio |
| `npx revelio-ai uninstall` | Removes Revelio, and keeps your knowledge base |

**Installed Revelio 0.3.0 or before?** It installed for you only, in `.revelio/`, and hid the knowledge base from git. Run `npm init revelio`, as above: it replaces that install, and git then sees `knowledge-base/`, ready to commit. Your QA results and history are kept.

## Not yet

- Apps with a `package.json`, on macOS or Linux. An app without one, Python only for example, gets one with `npm init -y` at its root. Windows is untested.
- Code references into TypeScript, JavaScript and Python only.
- One person per machine: QA results are not shared.
- The check covers structure, not whether the words are true.
- The token cost of mapping an Area is not measured yet.

## Feedback

Revelio is young, and feedback is the most useful thing you can give it. Report a bug in [Issues](https://github.com/AlexandreDeMoura/revelio/issues). Ask a question, share an idea, or show what you mapped in [Discussions](https://github.com/AlexandreDeMoura/revelio/discussions).

## License

[MIT](LICENSE)
