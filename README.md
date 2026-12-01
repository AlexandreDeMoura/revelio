<p align="center">
  <img src="docs/images/hero.png" alt="Revelio: understand the app your agent built, without reading its code" width="100%">
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=revelio-ai.revelio"><img alt="VS Code extension" src="https://img.shields.io/badge/VS%20Code-Install-0078d4"></a>
  <a href="https://www.npmjs.com/package/revelio-ai"><img alt="npm version" src="https://img.shields.io/npm/v/revelio-ai?color=ffc857&label=npm"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-8b97bf"></a>
  <img alt="Works with Claude Code and Codex" src="https://img.shields.io/badge/works%20with-Claude%20Code%20%C2%B7%20Codex-1d2340">
</p>

Your agent ships a feature in ten minutes. A month later, you own an app you can’t explain.

**Revelio has your agent write down what the app does, and update it whenever it changes the code.** You read your app as the people using it live it: what they do, what they see, what the system does, and where that is in the code.

<p align="center">
  <img src="docs/images/demo.gif" alt="From the Overview to a Flow, the code behind a Step, a Manual QA Check and a Case to judge" width="860">
</p>
<p align="center"><sub>Revelio in VS Code, on Pantry, a made-up recipes app.</sub></p>

## Try it

**In VS Code**: install [Revelio AI](https://marketplace.visualstudio.com/items?itemName=revelio-ai.revelio), open your app’s folder, and click **Revelio** in the status bar. It walks you through the rest.

**In a terminal**, in the folder with your app’s `package.json`:

```sh
npm init revelio
```

Then open a fresh Claude Code or Codex session and type `/map-the-app` (`$map-the-app` in Codex). The agent reads your code, proposes Areas, and writes the first Flows of the one you pick.

You need Node 20 or later, a git repo, and Claude Code or Codex. Revelio runs on your machine: it has no account, no cloud and no telemetry of its own. Your agent does the reading and the writing, on your plan.

## What you get

### Your app, told through its Flows

<img src="docs/images/flow.png" alt="A Flow: what the Cook does and sees, what the system does, and the Part behind a Step" width="720">

A **Flow** is one thing someone does in your app, step by step, with the ways it can go differently. Each Step names the **Parts** of the system it runs through. One click takes you from a Part to its code, or to your agent with a question about it.

### A test script for every path

<img src="docs/images/check-by-hand.png" alt="A Manual QA Check with passed, failed and could-not-perform steps" width="720">

Each path comes with a **Manual QA Check** to follow by hand. Mark each step, and hand the ones that failed to your agent. Changes lists the commits that edited a Flow, so you know what to check again.

### Bug or Feature?

<img src="docs/images/bug-or-feature.png" alt="A Case: a shared recipe is deleted. Bug, intended, or need reproduction?" width="720">

While it reads your code, the agent flags behaviors that may surprise you. Judge them one at a time, in VS Code: **Bug**, **Intended**, or **Need reproduction**. A Bug becomes a prompt for a fix plan. An intended behavior can be recorded in its Flow.

### It keeps up with your agent

<img src="docs/images/overview.png" alt="The Overview: Areas, Flows written and still to write, live" width="720">

After a code change, the agent updates the Flows it affects in the same task. At the end of its turn, a hook checks that every reference still points to real code, and asks for a repair when one does not. It all lives in `knowledge-base/`, in your repo, in plain YAML.

## Can you trust it?

As far as you can check it, and Revelio is built so that you can.

- **What is checked by a program**: the structure, every reference between files, and that every pointer lands on real code.
- **What is not**: whether the words are true. The agent can misunderstand something. That is why it puts concrete behavior in front of you, to read, question and try by hand.

Revelio does not review your code, replace your automated tests, or serve as your agent’s memory. It is not a code graph.

## Commands

| Command | What it does |
|---|---|
| `npm init revelio` | Installs Revelio in your app, or upgrades it |
| `npx revelio-ai view` | Opens your app’s Knowledge base in the browser, at http://localhost:4173 |
| `npx revelio-ai check` | Checks its structure and code references |
| `npx revelio-ai uninstall` | Removes Revelio, and keeps your Knowledge base |

| Ask your agent to | Claude Code | Codex |
|---|---|---|
| Start or resume mapping | `/map-the-app` | `$map-the-app` |
| Write a named Flow | `/write-a-flow Share the list` | `$write-a-flow Share the list` |
| Update after a code change | `/maintain-knowledge-base` | `$maintain-knowledge-base` |

You can also ask in plain words. Both agents share one Mapping record, so either can carry on where the other stopped.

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

Revelio was called Fledgy until 0.3.0, and installed for you only, in `.revelio/`, with the Knowledge base hidden from git. Run `npm init revelio`: it replaces that install, and git then sees `knowledge-base/`, ready to commit. Your QA Results and history are kept.

</details>

## Not yet

- Apps without a `package.json`: run `npm init -y` at the root first. Windows is untested.
- Code references into languages other than TypeScript, JavaScript and Python.
- QA Results shared in a team: they stay on your computer.
- A measure of the tokens that mapping an Area costs.

## Help shape it

Revelio is young. The most useful thing you can tell me is where it was wrong about your app. [Show what you mapped, or ask](https://github.com/AlexandreDeMoura/revelio/discussions) · [Report a bug](https://github.com/AlexandreDeMoura/revelio/issues) · [Contribute](CONTRIBUTING.md) · [The words Revelio uses](docs/words.md)

[MIT](LICENSE) © Alexandre de Moura
