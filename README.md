<p align="center">
  <img src="docs/images/hero.png" alt="Revelio: understand your app, without reading its code. Beside it, the Revelio view in VS Code shows a Flow, its Steps in plain words and where each Part lives in the code" width="100%">
</p>

<p align="center"><b>A plain-words Knowledge base of your app, kept true to the code by your agent.</b></p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=revelio-ai.revelio"><img alt="VS Code extension" src="https://img.shields.io/badge/VS%20Code-Install-0078d4"></a>
  <a href="https://www.npmjs.com/package/revelio-ai"><img alt="npm version" src="https://img.shields.io/npm/v/revelio-ai?color=ffc857&label=npm"></a>
  <a href="https://github.com/AlexandreDeMoura/revelio/blob/main/LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-8b97bf"></a>
  <img alt="Works with Claude Code and Codex" src="https://img.shields.io/badge/works%20with-Claude%20Code%20%C2%B7%20Codex-1d2340">
</p>

Your agent ships a feature in ten minutes. A month later, you own an app you can’t explain.

**Revelio has your agent write down what the app does, and update it whenever it changes the code.** You read your app as the people using it live it: what they do, what they see, what the system does, and where that is in the code.

<p align="center">
  <a href="https://github.com/AlexandreDeMoura/revelio/blob/main/docs/images/revelio-promo.mp4"><img src="docs/images/revelio-promo.gif" alt="Revelio in VS Code, beside Claude Code. The agent maps Dispatch, an example app, and writes each thing people can do in it as a Flow while Revelio shows its progress live. Then a Flow: each Step says what the person does, what they see and what the system does, and a Part opens to show where it lives in the code" width="860"></a>
</p>
<p align="center"><sub>Revelio on Dispatch, an example app. <a href="https://github.com/AlexandreDeMoura/revelio/blob/main/docs/images/revelio-promo.mp4">Watch the full tour, with sound (2 min)</a>.</sub></p>

## Try it

Revelio has two pieces. **The package**, `revelio-ai`, goes in your app: it gives your agent the skills and the hook that write and check the Knowledge base. **The VS Code extension**, Revelio AI, is where you read the Knowledge base, mark Manual QA Checks and judge Cases. Start with either one. The extension can install the package for you.

### Start in VS Code

1. Install the extension [Revelio AI](https://marketplace.visualstudio.com/items?itemName=revelio-ai.revelio). Do one of these:
   - Open the Extensions view (⇧⌘X, or Ctrl+Shift+X), search for **Revelio AI**, and click **Install**.
   - Or, in a terminal: `code --install-extension revelio-ai.revelio`
2. Open your app’s folder and click **Revelio** in the status bar (or ⇧⌘P → **Revelio: Open**).
3. Click **Install it in the terminal**. It runs `npm init revelio@latest` in your app. If your app’s folder has no `package.json`, the card offers the folders of your app that have one. Commit the files it lists.
4. Click **Map it with the agent**, and pick an Area.

The extension is on the Visual Studio Marketplace only. Cursor, Windsurf and VSCodium install from Open VSX, where it is not yet. Use the terminal path below, and read your Knowledge base with `npx revelio-ai view`.

### Start in a terminal

In the folder with your app’s `package.json`:

```sh
npm init revelio@latest
```

Then open a fresh Claude Code or Codex session and type `/map-the-app` (`$map-the-app` in Codex). The agent reads your code, splits the app into a few Areas, and starts to write the Flows of the one you pick.

To read the Knowledge base, add the VS Code extension (step 1 above) and click **Revelio** in the status bar, or run `npx revelio-ai view` to open it in the browser.

You need Node 20 or later, a git repo, and Claude Code or Codex. Revelio runs on your machine: it has no account, no cloud and no telemetry of its own. Your agent does the reading and the writing, on your plan.

## What you get

### Your app, told through its Flows

<img src="docs/images/flow-and-its-code.png" alt="Two Steps of the Flow 'Change a staff member's role': what the Administrator does and sees, what the system does, and the Variants that leave at Step 2. The Part 'Audit event' is open, with where it lives in the code: three files, each one click away" width="720">

A **Flow** is one thing someone does in your app, step by step, with the ways it can go differently. Each Step names the **Parts** of the system it runs through. One click takes you from a Part to its code, or to your agent with a question about it.

### A test script for every path

<a href="https://github.com/AlexandreDeMoura/revelio/blob/main/docs/images/revelio-check-by-hand.mp4"><img src="docs/images/revelio-check-by-hand.gif" alt="A Manual QA Check of Dispatch. In the app, Jamie still gets the Technician workspace after a reload. Back in Revelio, the QA Step gets a note and is marked Failed. Revelio writes a prompt with what was done, what was expected and what was seen, and it goes to Codex" width="860"></a>
<p><sub>One Manual QA Check, from the bug in the app to the prompt for your agent. <a href="https://github.com/AlexandreDeMoura/revelio/blob/main/docs/images/revelio-check-by-hand.mp4">Watch it in full, with sound (2 min)</a>.</sub></p>

Each path comes with a **Manual QA Check** to follow by hand. Mark each step, and hand the ones that failed to your agent. Revelio lists the commits that changed each Flow, so you know what to check again.

### Bug or Feature?

<img src="docs/images/bug-or-feature.png" alt="A Case: a shared recipe is deleted. Bug, intended, or need reproduction?" width="720">

While it reads your code, the agent flags behaviors that may surprise you. Judge them one at a time in the browser or VS Code. Choose **Bug**, **Intended**, or **Need reproduction**. A Bug becomes a prompt for a fix plan. An intended behavior can be recorded in its Flow. Both views share your Casebook, including Cases you put aside to decide later.

### It keeps up with your agent

<img src="docs/images/agent-mapping.png" alt="VS Code with Revelio's Overview beside Claude Code running /map-the-app. 22 of 23 Flows are written, and the agent is working on the Area Team and access" width="860">

After a code change, the agent updates the Flows it affects in the same task. At the end of its turn, a hook checks that every reference still points to real code, and asks for a repair when one does not. It all lives in `knowledge-base/`, in your repo, in plain YAML.

## Can you trust it?

As far as you can check it, and Revelio is built so that you can.

- **What is checked by a program**: the structure, every reference between files, and that every pointer lands on real code.
- **What is not**: whether the words are true. The agent can misunderstand something. That is why it puts concrete behavior in front of you, to read, question and try by hand.

Revelio does not review your code, replace your automated tests, or serve as your agent’s memory. It is not a code graph.

## Commands

| Command | What it does |
|---|---|
| `npm init revelio@latest` | Installs Revelio in your app, or upgrades it |
| `npx revelio-ai view` | Opens your app’s Knowledge base in the browser, at http://localhost:4173 |
| `npx revelio-ai check` | Checks its structure and code references |
| `npx revelio-ai uninstall` | Removes Revelio, and keeps your Knowledge base |

| Ask your agent to | Claude Code | Codex |
|---|---|---|
| Start or resume mapping | `/map-the-app` | `$map-the-app` |
| Write a named Flow | `/write-a-flow Share the list` | `$write-a-flow Share the list` |
| Update after a code change | `/maintain-knowledge-base` | `$maintain-knowledge-base` |

You can also ask in plain words. Claude Code and Codex can each carry on a mapping where the other stopped.

<details>
<summary><b>What gets installed, and Codex hook trust</b></summary>

<br>

With pnpm, yarn or bun, add `revelio-ai` as a dev dependency, then run `npx revelio-ai init`. Commit the files `init` lists, along with `knowledge-base/`.

| Agent | Skills | Hooks | Project instructions |
|---|---|---|---|
| Codex | `.agents/skills/` links to the shared skills | `.codex/hooks.json` | `AGENTS.md` |
| Claude Code | `.claude/skills/` contains the shared skills | `.claude/settings.json` | `CLAUDE.md` |

**In Codex, trust the project, open `/hooks` and review and trust Revelio’s hooks.** Codex asks again when a hook definition changes. [Codex hook trust](https://learn.chatgpt.com/docs/hooks#review-and-trust-hooks)

</details>

<details>
<summary><b>Upgrading from 0.3.0 or before, or from Fledgy</b></summary>

<br>

Revelio was called Fledgy until 0.3.0, and installed for you only, in `.revelio/`, with the Knowledge base hidden from git. Run `npm init revelio@latest`: it replaces that install, and git then sees `knowledge-base/`, ready to commit. Your QA Results and history are kept.

</details>

## Not yet

- Apps without a `package.json`: run `npm init -y` at the root first. Windows is untested.
- Code references into languages other than TypeScript, JavaScript and Python.
- Manual QA Checks marked as a team: what you mark stays on your computer.
- A measure of the tokens that mapping an Area costs.

## Help shape it

Revelio is young. The most useful thing you can tell me is where it was wrong about your app. [Show what you mapped, or ask](https://github.com/AlexandreDeMoura/revelio/discussions) · [Report a bug](https://github.com/AlexandreDeMoura/revelio/issues) · [Contribute](CONTRIBUTING.md) · [The words Revelio uses](docs/words.md)

[MIT](LICENSE) © Alexandre de Moura
