# Revelio AI

**Understand the app your agent built, without reading its code.**

Your coding agent writes down what your app does, in plain words, and updates it whenever it changes the code. Revelio shows it beside your code.

![From the Overview to a Flow, the code behind a Step, a Manual QA Check and a Case to judge](https://raw.githubusercontent.com/AlexandreDeMoura/revelio/main/docs/images/demo.gif)

*Pantry is a made-up recipes app.*

## What you can do

- **Read your app through its Flows.** Each Step says what the person does, what they see, and what the system does.
- **Go to the code.** Each Step names the Parts it runs through. A click opens the code beside the view.
- **Check by hand.** Every path has a Manual QA Check. Your QA Results stay on your computer.
- **Judge: Bug or Feature?** The agent flags surprising behaviors. You rule on them one at a time.
- **See what changed.** The commits that edited a Flow, with their diffs.
- **Hand a prompt to your agent.** Claude Code or Codex, in its sidebar or a terminal. You always send it yourself.

## Get started

1. Open your app’s folder and click **Revelio** in the status bar.
2. **Install it in the terminal** runs `npm init revelio`. Commit the files it lists.
3. **Map it with the agent**, pick an Area, and read its first Flows as they are written.

You need Node 20 or later, a git repo with a `package.json`, and Claude Code or Codex. macOS and Linux; Windows is untested.

## What it writes

The extension itself collects nothing and sends nothing. It opens terminals only when you click.

- **In your app**: `npm init revelio` adds skills and hooks for your agent, and the agent writes `knowledge-base/`. `npx revelio-ai uninstall` removes Revelio and keeps your Knowledge base.
- **On your computer**: your QA Results, your Casebook and what the agent did, in `~/.revelio/`.

An automated check verifies that the Knowledge base is well formed and points to real code. It cannot prove that every sentence is true: read it, question it, try it.

[Documentation and source](https://github.com/AlexandreDeMoura/revelio) · [Questions and ideas](https://github.com/AlexandreDeMoura/revelio/discussions) · [Report a bug](https://github.com/AlexandreDeMoura/revelio/issues)
