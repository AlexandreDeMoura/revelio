# Developing the VS Code extension

The extension is its own package, with its own dependencies, tests and build. Run every command below from `packages/vscode-extension/`. The repo root's `npm test` does not run these tests.

## Two halves

- **The extension host**, in `src/`, runs in VS Code's Node and can use the `vscode` API. `src/extension.ts` registers the **Revelio: Open** command and puts a **Revelio** button that runs it at the right of the status bar, so the extension starts with VS Code; `src/revelio-panel.ts` opens the Revelio view, a tab in the editor, and keeps at most one open. esbuild bundles it into `dist/extension.js`.
- **The webview**, in `webview/`, is the page inside that tab: React and TypeScript, in a browser with no Node and no `vscode` API. Vite builds it into `dist/webview/webview.js` and `webview.css`.

`src/webview-html.ts` writes the page that joins the two. Its Content Security Policy lets in nothing but the extension's own files and runs only the one script carrying a fresh nonce. For that reason the webview is built as a single script with no chunks, and inline scripts or styles in the page do not run.

The CLI bundles the same React pages and styles with `webview/src/browser.tsx` and `browser-host.ts` for localhost. The root build writes that bundle to `dist/browser/` in the CLI package. The local server supplies the data, source and diffs. VS Code uses `webview/src/main.tsx` and its own editor actions.

The two talk through `webview.postMessage` and `acquireVsCodeApi().postMessage`. `src/messages.ts` types every message, in both directions, and both halves import it, so it holds only types. When the webview sends `ready`, the extension answers with the knowledge base of the first folder open in VS Code, or with why it has none (`src/knowledge-base-message.ts`), and with the Builder's QA Results (`../../src/view/qa-results-message.ts`), then with what git says of each Flow (`../../src/view/changes-message.ts`), which takes longer: its last change, the Flows whose file is new, not tracked or added but not committed yet, and the latest 30 commits that changed a Flow file, with the paths they edited. It sends both again whenever a file under `knowledge-base/` changes, or the open folder does, and sends what git says again when a commit, a checkout or staging moves git, or a file an Anchor points to changes (`src/refresh.ts`). Check by hand sends `recordQaResult`, `noteQaResult` and `resetQaResults`, which `../../src/view/qa-results-message.ts` writes with the web view's own code (`src/qa-results.ts` at the repo root), in the same file under `~/.revelio/`, so what one view records the other shows; the extension then sends the QA Results again. It also watches that file, which is outside the open folder, with its own watcher (`src/personal-file-watch.ts`), and sends the QA Results again when the web view writes it. It does the same with the Builder’s Casebook (`../../src/casebook.ts`, `casebook.json` in the same folder): it sends `casebook`, and writes what Bug or Feature? sends as `judgeCase`, `undoCase` and `followUpCase`, the edited prompt of a Ruling and where it was handed over (`../../src/view/casebook-message.ts`). Each change names when the entry it starts from last changed, so a change to a Case that another window changed meanwhile is refused. The local browser polls the same Casebook and sends Rulings, undo and follow-ups to `/api/casebook`. It sends `activity` too (`../../src/view/activity-message.ts`): the activity events that Revelio's CLI records in `~/.revelio/<first commit>/activity/` (the agent's hooks that `init` installs, the Stop hook, `revelio check` and `revelio progress`, in the repo root's `src/activity.ts`), what the Mapping record says, and how Claude Code says its sessions of the app are. It watches that folder with its own watcher (`src/activity-watch.ts`), and, while the view is visible and the events say a session may still work, runs `claude agents --json --cwd <app>` every 5 seconds (`../../src/view/agent-sessions.ts`), since no hook tells of an Esc or a closed window. `../../src/view/agent-work.ts`, which both halves use, says from these which session works now, and whether it maps. The page's other buttons send `openAnchor`, `openFlowFile`, `openCommit`, `openUncommitted`, `openTerminal` (with a `command` to run, from the Overview's **Check it in the terminal**, in the folder that has the Revelio package: `src/package-folder.ts`), which `src/actions.ts` carries out: the first two open a file beside the view, at the Anchor's symbol when the editor or the text can find it; `openCommit` opens beside the view VS Code's changes editor (the `vscode.changes` command) on what the commit that last changed the Flow changed in the files that made it change the Flow, read from git by `../../src/view/commit-changes.ts` and given to the editor through the `revelio-commit:` scheme that `src/extension.ts` registers; `openUncommitted` opens beside the view VS Code's diff editor on a file as the last commit has it and as it is on disk. Every button that asks an agent opens the pop-up of `webview/src/handoff-dialog.tsx`, which shows the prompt and where it can go. It sends `readHandoffTargets`, answered with `handoffTargets` (what is unavailable from this window and why, and where the last prompt went, kept in the extension's `globalState`), then `handOff`, answered with `handedOff`: whether the agent opened and whether the prompt is copied. The pop-up then says what to do next, or what to do with the prompt when the agent did not open; its **Copy again** sends `copyPrompt`, answered with `promptCopied`. `src/handoff.ts` carries these out: it always copies the prompt, then opens a terminal that runs `claude --prefill <prompt>` (an option `claude --help` does not list), the Claude Code sidebar (`claude-vscode.sidebar.open` with the prompt, an argument its documentation does not list; its `vscode://` link only opens editor tabs), a terminal that runs `codex`, or the Codex sidebar (`chatgpt.openSidebar`). It never sends a prompt. `../../src/view/terminal-targets.ts` says what the computer has, for both views, and `../../src/view/handoff.ts` holds the words both halves use. The browser opens the same pop-up: `webview/src/browser-host.ts` answers these messages, copies the prompt with the browser’s clipboard, and asks the local server (`/api/handoff`) for a terminal window (`../../src/view/browser-terminal.ts`). It offers no VS Code extension (`targetsIn` in `handoff.ts`), and keeps where the last prompt went in `localStorage`. In the webview, `webview/src/host.ts` is the one place that calls `acquireVsCodeApi`; the page receives it as a `Host`, which tests replace. `webview/src/to-flow.ts` turns the knowledge base into what the Flow page shows, and `webview/src/to-overview.ts` into what the Overview shows. The Overview's **Happening now** lists what changed between the knowledge bases the extension sent since the view opened (`webview/src/happening-now.ts`), and what the agent and the terminal did since then (`webview/src/activity.ts`), which also says what the status line, the Area in blue and the Flow to write being written show while the agent maps. **Changes** (`webview/src/changes-page.tsx`) lists commits that edited Flow files, newest first, as `webview/src/to-changes.ts` makes them from what git says. The view opens on the Overview (`webview/src/overview-page.tsx`), or on the page it last showed; `webview/src/toolbar.tsx` is the bar along the top of every page.

## Code shared with the web view

The extension reads the knowledge base and what git says of it with the same code as the web view that `npx revelio-ai view` serves. Each host uses `knowledgeBaseReader` in `src/read-knowledge-base.ts` to keep the last readable version of each file for its pages, Changes and QA Results. `changeReader` in `src/flow-changes.ts` reads what git says. Esbuild bundles both into `dist/extension.js`. The shape the hosts send to the shared pages is in `src/knowledge-base.ts`.

That code needs the repo root's packages (`yaml`, `web-tree-sitter`) and grammars, so run `npm install` and `npm run grammars` at the repo root as well as `npm install` here. It finds its tree-sitter files from where it runs, so `esbuild.mjs` gives the bundle its own `import.meta.url` and copies `web-tree-sitter.wasm` into `dist/` and the grammars into `grammars/`, both packaged with the extension.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Installs the dependencies. Run it at the repo root too (see "Code shared with the web view"). Commit the `package-lock.json` it writes; CI runs `npm ci`. |
| `npm run build` | Builds both halves into `dist/`. |
| `npm run typecheck` | Checks the types of the host, the webview and the integration tests. |
| `npm test` | Runs the unit tests with vitest: the host's in Node, the webview's in jsdom. |
| `npm run test:integration` | Builds, then runs `test/integration/` inside a VS Code it downloads into `.vscode-test/`. |
| `npm run package:release` | Typechecks, builds minified, and writes `revelio-release.vsix` at the version in `package.json`, for the Marketplace (see `docs/releasing.md`, at the repo root). |
| `npm run package` | Typechecks, bumps the patch version, builds minified, and writes `revelio-<version>.vsix`, removing older ones. |

## Running it

Run `npm install` here first.

### Try your changes in VS Code

This is how the Builder tries a change: in the VS Code they use, with the extension installed.

1. `npm run package` builds, bumps the patch version in `package.json` (commit that change with the rest) and writes `revelio-<version>.vsix`, keeping only the newest one. A new version is how VS Code knows the installed extension changed.
2. `code --install-extension revelio-*.vsix`. `code` is VS Code's own CLI: ⇧⌘P → **Shell Command: Install 'code' command in PATH**. Without it, use **Extensions: Install from VSIX…**.
3. **Developer: Reload Window** in every window that was already open. Until then, a window runs the extension it had.
4. ⇧⌘P → **Revelio: Open**.

### Run and Debug (optional)

Open the repo root in VS Code and press F5 (fn+F5 on a Mac keyboard), or start "Run the Revelio extension" from Run and Debug. It starts both watchers, then opens a second VS Code window, the Extension Development Host, with only this extension loaded and this repo open, so the view shows this repo's own `knowledge-base/` (see `docs/dogfooding.md`). The repo opens through `.vscode/extension-host.code-workspace`, since VS Code refuses to open a folder another window already has open: for the same reason, opening the repo folder by hand in that window does nothing. To try another app, open its folder in that window. The Revelio view does not open by itself: run **Revelio: Open** from the Command Palette (Cmd+Shift+P) in that window. After a change, run **Developer: Reload Window** in that window.

An agent checking a change in real VS Code from its own shell follows `docs/e2e-vscode.md` instead.

## Manual QA

One checklist per thing the view does. Run them in the installed extension (see "Try your changes in VS Code"), in a window open on an app with a `knowledge-base/`, such as this repo. When a change adds to or changes what the view does, change its checklist here.

### Compare with the local browser

- [ ] From the repo root, run `npm run build && node dist/cli.js view`. Open its printed URL and **Revelio: Open** on the same checkout. Compare the Overview, expand the same Area, and search for the same Part in both.
- [ ] Choose a Variant and **Check by hand** in the browser, then reload its URL. The same path and tab should open. Record a QA Result with a note and confirm it appears in VS Code. Use **Start over** in VS Code and confirm the browser updates.
- [ ] In the browser, open **Bug or Feature?** and rule a Case. Open the **Casebook** in VS Code and confirm the Ruling appears. Rule it again in VS Code and check that the browser shows the change. Open that Case from the browser Casebook and reload its URL. The same Case should open.
- [ ] **Map it with the agent** opens the same pop-up in both. The browser offers only Claude Code in a terminal, Codex in a terminal and Copy the prompt; VS Code offers its two extensions too. **Claude Code in a terminal** opens a new Terminal window in the app's folder with the prompt typed in and not sent; **Codex in a terminal** opens one running `codex` with an empty box: paste. After each, the pop-up says what to do next, **Done** closes it, and the card says where the prompt is for a few seconds, then shows the button again. The next time that place is chosen, with **Last used**. Try a Part question and a failed QA Step with “quotes”, `&`, `%` and line breaks in its note.
- [ ] Open the pop-up in the browser, stop `view` in its terminal, then hand over to Claude Code in a terminal: the pop-up says it didn’t open and that the server didn’t answer, and shows the prompt. **Choose another place** goes back.
- [ ] Save a change inside an Anchor. Open **Changes** in both views and click the file. Compare the browser diff with VS Code’s diff editor. Open the Part's Anchor and compare the selected line.

### Opening the view

- [ ] ⇧⌘P → **Revelio: Open** opens a Revelio tab in the editor.
- [ ] Once VS Code has started, a **Revelio** button with a map icon is at the right of the status bar. Its tooltip says "Open the Revelio view", and clicking it opens the Revelio tab, as **Revelio: Open** does.
- [ ] Running it again, with the tab open, brings that tab forward instead of opening a second.
- [ ] After closing the tab, **Revelio: Open** opens it again.
- [ ] With the tab open, **Developer: Reload Window** brings it back after the reload, still showing the knowledge base.

### No knowledge base

- [ ] In a window with no folder open, the view says "Open your app's folder in VS Code to see its Knowledge base." over **Open a folder**, which opens VS Code's own dialog.

### An app without Revelio

- [ ] In a git repo with a `package.json`, no `knowledge-base/` and no Revelio, the card says "Install Revelio in <app>" and offers **Install it in the terminal**, over "How it goes".
- [ ] **Install it in the terminal** opens a terminal named Revelio and runs `npm init revelio@latest` in the app's folder. When it says Revelio is installed, the card becomes "Map <app> with an agent" without a reload.
- [ ] Delete `.claude/skills/map-the-app/`: the install card is back.
- [ ] In a git repo with no `package.json` at its root but with `web/package.json` and `desktop/package.json`, the card says the app has no `package.json` in this folder and offers **Install it in desktop/** and **Install it in web/**. Each opens a terminal named Revelio in that folder and runs `npm init revelio@latest`. Once installed, the card becomes "Map <app> with an agent" and the knowledge base is read at the root.
- [ ] In a git repo with no `package.json` at all, the card says to run `npm init -y` and offers **Open a terminal here**, which opens a terminal in the app's folder. Run `npm init -y` there: the card offers **Install it in the terminal** without a reload.

### The listing

- [ ] In the Extensions view, Revelio AI has its icon, its description and no **Preview** badge. Its **Details** page is the repo README: its images load (once they are on `main`), and its links open on GitHub.
- [ ] ⇧⌘P → **Welcome: Open Walkthrough…** → **Get started with Revelio** has three steps, and **Open Revelio** opens the view.

### An app with nothing mapped yet

- [ ] In an app with Revelio installed and no `knowledge-base/`, or one with no Flow written and no Flow to write, the Overview says "Nothing is mapped yet." over the card "Map <app> with an agent", then "How it goes" with three numbered steps, then "Areas" with "None yet" and three empty rows. The toolbar has **Changes** and no search.
- [ ] **How mapping works** scrolls to "How it goes" in a short view. **Changes** opens Changes, and **Overview** comes back.
- [ ] **Map it with the agent** opens the pop-up "Map the app with an agent". Cancelling leaves the button. Once handed over and the pop-up closed, the card says where the prompt is and how to start mapping, in place of the button, for about 6 seconds; then the button is back, and hands the prompt over again.
- [ ] Send the prompt (Revelio must be installed in the app, so that its hooks and skills are there). The header says "Mapping has started. Nothing is written yet.", and the card turns blue: a pulsing dot, **Mapping now** and what the agent does, then "Claude Code is reading your code, in its sidebar." (or the agent and place you chose). Step 1 says "Now: the agent". **Happening now** lists what the agent does.
- [ ] When the agent asks you for a permission, the card says **Waiting for you** and step 1 says "Now: your turn". Press Esc before the agent saves the Mapping record: the card offers **Map it with the agent** again.
- [ ] Once the agent has saved `knowledge-base/mapping-record.md` and stopped, the header says "N Areas found. No Flow is written yet.", and the card says **Your turn** and "Pick the Area to start with in <the agent's place>.", over the Areas of the Mapping record. Step 1 says "Done", step 2 "Now: your turn". Happening now lists "Saved knowledge-base/mapping-record.md" and "Found N Areas: …". Reload the window: the Areas are still listed, and the card says to pick one in "your agent".
- [ ] Pick an Area: while the agent works, the card says **Mapping now**, and step 3 "Now: the agent" once the agent has said which Area it works on. When it lists that Area's Flows to write, the page becomes the Overview, and the agent writes up to five of them without asking anything. Each shows as a written Flow once saved.

### Reading while the Knowledge base changes

- [ ] Expand an Area on the Overview and scroll down. With an agent working in the app, save invalid YAML in one of its Flow files. The Area stays open and the scroll position holds. A quiet notice says the Knowledge base is being updated.
- [ ] Save a valid wording change in a different Flow and add an empty new Flow file. **Happening now** reports the wording change. The unreadable files produce no saved, changed or removed entries.
- [ ] Find the affected Flow through **Go to a Flow or Part**. Its last readable Steps are still there. Open an Anchor, switch to **Check by hand**, and record a QA Result. In the local browser, repeat while the files are still unreadable.
- [ ] Let the agent stop with a file still unreadable. The notice names the file, offers **Run the check in the terminal**, and keeps the error under **Technical details**. Close and reopen Revelio while the file is unreadable. The other Flows are still available through the Overview and search.
- [ ] Restore the Flow and remove the empty new file. The notice disappears by itself. If Revelio was waiting to open the affected Flow, it opens there.

### The Overview

- [ ] The view opens on the Overview, or on the Flow it last showed when it was hidden or the window reloaded. The breadcrumb says "<app> › Overview", and the toolbar's **Overview** is shown as the page you are on.
- [ ] The Overview says "N of M Flows are written. K more are waiting to be written.", as `knowledge-base/` says, over a bar with one segment per Flow, the written ones filled, and those new and not committed yet in blue after them. With Flows to write and no Flow written, it says "No Flow is written yet." instead of the first sentence.
- [ ] The list's frame starts with a green dot, **Live** and "Watching knowledge-base/. Changes show up here the moment they are saved.", and ends with what the marks mean: Flow written, Flow still to write, New, not committed yet, Part.
- [ ] The list shows every Area of `areas.yaml`, closed, with "N of M written" and a small bar, so **Happening now** shows without a scroll. Clicking an Area opens it; clicking again closes it. Open an Area, open a Flow, then go back to the Overview: the Area is still open.
- [ ] Each written Flow shows its Actor, the Flows it "needs … first" and the Flows it is "needed before", as its "Before it starts" says, and its Parts as small squares with "N Parts". Clicking it opens its Flow page at its top.
- [ ] Save a new Flow file in `knowledge-base/flows/`: without a reload, its row shows a blue dot, a blue **New · not committed** badge, a blue background and blue Parts, and its segments in its Area's bar and in the header's bar turn blue. `git add` the file: it stays new. Commit it: it is marked as written, with no badge.
- [ ] Each Flow to write shows its name and "Still to write.". The one that the most written Flows depend on has a **Start here** badge.
- [ ] **What to map next** names first the Flows to write that written Flows depend on, the one to start with first, then "N Flows · <Area>" for what each Area has left. Without a Flow to write, it says "Every Flow is written." and offers only the terminal.
- [ ] **Map it with the agent** opens the pop-up "Map the app with an agent" (see *Hand a prompt to an agent*). Once handed over and the pop-up closed, the card says where the prompt is and how to send it, in place of the button, for about 6 seconds; then **Map it with the agent** and **Write it with the agent** are back. Cancelling leaves the button.
- [ ] Under the Flow to write with **Start here**, **Write it with the agent** opens the pop-up "Write “<name>” with an agent", whose prompt names that Flow. It is not there while the agent maps, nor for the few seconds after a prompt is handed over.
- [ ] **Check it in the terminal** opens a terminal named Revelio in the folder that has the Revelio package (in this repo, `.dogfood/`), and runs `npx revelio-ai check` there.
- [ ] With the Overview open, type `/map-the-app` in Claude Code in this folder and send it (Revelio must be installed in the app with this version's `init`, so that its hooks are in `.claude/settings.json`). Within a few seconds the status line turns blue: a pulsing dot, **Mapping now** and what the agent does, such as "Reading the code behind <Area>.". **Happening now** lists "The agent started mapping with /map-the-app" with a chat icon. **What to map next** says "The agent is mapping in the chat." in place of **Map it with the agent**.
- [ ] In a trusted workspace with this version of Revelio installed, review its project hooks in Codex with `/hooks`. Send `$map-the-app` from the Codex CLI or sidebar. The Overview shows **Mapping now**, even with Claude Code running alongside it. When the turn finishes, **Happening now** lists the Stop hook’s check.
- [ ] Choose a named Flow to write and select Codex. Paste the draft into Codex and check it names that Flow. After you send it, the Flow that Codex writes appears in the Overview.
- [ ] Once the agent has said which Area it works on, that Area's row is blue, with "The agent is working here". When it writes a Flow to write, open that Area: the Flow's row is blue, with a pulsing ring and "Being written by the agent.". Once the Flow's file is saved, Happening now lists "Saved the Flow “<name>”" with a chat icon, and the row is a written Flow.
- [ ] When the agent asks you for a permission, the status line says **Waiting for you** and "The agent is waiting for you in the chat.", and so does **What to map next**.
- [ ] When the agent stops, Happening now lists the check the Stop hook ran ("When the agent stopped: Knowledge base check passed.") and "The agent stopped"; the status line says **Live** again and **Map it with the agent** comes back. Do it again and press Esc while the agent works: within about 5 seconds the view says **Live** too.
- [ ] Interrupt a Codex mapping turn while the Overview says **Mapping now** and confirm the status returns to **Live**. Click **Check it in the terminal** and confirm the result appears in **Happening now** while the status stays **Live**. Start another Codex mapping turn and confirm **Mapping now** appears again.
- [ ] Run `npx revelio-ai check` in a terminal outside VS Code: Happening now lists "npx revelio-ai check: Knowledge base check passed." with a terminal icon.
- [ ] **Happening now** says "Nothing has changed since you opened this view." Then, with the Overview open, add a Flow to write in `areas.yaml` and change a Flow's `goal`, and save each: it lists "Added the Flow to write “<name>”" and "Changed the Flow “<name>”", the newest first, each with how long ago. Open a Flow and come back: the list is still there. Nothing pops up over the view.

### Bug or Feature?

The Cases come from the Flags of `knowledge-base/flows/*.yaml`. Their format is in `skills/maintain-knowledge-base/flags.md`, at the repo root. Use a test repo with at least four Flags, one of them with `two_contexts`, one with `severity: high` that comes last in its file, and one with `severity: low`. Compare each screen with its artboard, in a dark and a light theme and at 500 px.

- [ ] The Overview has a **Bug or Feature?** band above the list, with the number of new Cases. Its button reads **Judge it**, **Judge them**, or **Start a Section** above three. The same band appears in the browser.
- [ ] The band counts the low Case apart: "… 1 more, which the mapper expects to be low, comes last." The first Case of the Section is the high one, and the low one comes last. Rule every Case but the low one: the band is no longer highlighted, its button is secondary, and it says the Case waits "when you have time".
- [ ] After a Ruling, a Flag with a `severity` says under the mapper's reason "If it is a bug, the mapper expects it to be …". Before the Ruling, it does not show.
- [ ] The button opens a Case on "How you get there" and the moment. No reason, quote or Step shows before the Ruling.
- [ ] By keyboard alone: `1` asks "How bad?", `Esc` goes back, `1` `3` rules "Bug · High". The follow-up comes first, then the reason, the quotes, and the Parts, folded. A quote opens its Flow, and a place in the code opens beside the view. Back through **Overview**, the same Case shows.
- [ ] `U` takes the Ruling back, and the reason is hidden again. `2` rules Intended, `N` opens the next Case, `D` puts one aside with nothing revealed.
- [ ] Hold `1` down on a Case: it asks "How bad?" and stops there. Open **Go to a Flow or Part** and type `2`: nothing is ruled.
- [ ] In a Two-context case, `1` then `3` (fine in both) and `Enter` rule Intended; `2` `4` `Enter` ask "How bad?"; `1` `4` ask when it’s a defect, and `Enter` in the field rules the split. A Section has at most one.
- [ ] A Bug shows "Ask an agent for a fix plan": its prompt has the severity, the Walkthrough, the moment, what it should do instead, the quotes and the Parts' Anchors, and not the mapper's reason. Edit it, press `Esc` and reload the window: the edited prompt is there. **Go back to Revelio’s prompt** restores it. In the prompt, `U`, `N` and `D` are typed.
- [ ] **Ask an agent for a fix plan…** opens the pop-up with the prompt as edited. **Cancel** notes nothing. Once handed over and the pop-up closed, the Case says "Handed over." and where, and the button reads **Hand it over again**, after a reload too. Emptying the prompt turns the button off.
- [ ] Intended shows "Record it in the Flow", with "Would add to:" the Flow and its Step (the Flow alone for a Flag with no `at`), the sentence, and "Suggested · not in the Flow yet", which reads "Suggested · handed over" after a handoff. A split adds the condition and which situation is fine. Hand each over to a real agent in a test repo: the Flow says "on purpose", an Intended Flag is gone, and a split keeps its Flag.
- [ ] Need reproduction shows "Try it yourself", the steps and "Look for", and no prompt. Open the Case from the Casebook: **Rule it again** takes a new Ruling.
- [ ] Hand a prompt over, then **Rule it again** with another Ruling: the prompt is the new Ruling's, and "Handed over." is gone. `U` gives the earlier Ruling, its prompt and its note back.
- [ ] With the same app open in two windows, edit a Ruling's prompt in one: the other shows it, and it wins over what is being typed there.
- [ ] Open the pop-up, hand the prompt over, remove the Flag from its Flow's file and save, then close the pop-up: the note is kept, no error shows, and the prompt is to read only ("As it was saved").
- [ ] After the last Case, `N` shows "A good place to stop" with each Ruling and how many new Cases wait. `N` again opens Section 2.
- [ ] `B` opens the Casebook: "To decide", then "Ruled", with filters. Reload the window: everything is still there, and a ruled Case offers **Rule it again** instead of Undo. `Esc` then keeps its Ruling.
- [ ] Reopen an Undecided Two-context case from the Casebook: its two situations and their keys are there.
- [ ] Remove a ruled Case’s Flag and save: the Casebook says "no longer in the Knowledge base", and the Case still reads whole and takes no Ruling. Add it back with another `id`: it is a new Case.
- [ ] Remove the `moment` of one Flag: a notice above the Case names the Flag and its file, **Open the file** opens it, and the other Cases show. With no other new Case, the page says "Revelio couldn’t read the Cases".
- [ ] Set aside `casebook.json` in `~/.revelio/<first commit>/` and write `{` in it: the page names the file, takes no Ruling, and leaves it as it is. Put it back: the Cases show.
- [ ] In a folder with a `knowledge-base/` and no commit, the band says why and has no button.
- [ ] With two windows on the same repo, a Ruling made in one shows in the other.

### Changes

- [ ] Open **Changes** from the Overview. Compare the entries with the latest commits that changed `knowledge-base/flows/*.yaml`. A commit editing just code, Parts or Areas is absent.
- [ ] In a disposable app, edit and save a Flow file. The timeline still shows the same commits. Commit the edit together with a code change. The new commit appears first and counts the edited Flow once.
- [ ] Click the short commit id. The changes editor shows the Flow file. **Open** and **Check by hand** open the corresponding tabs for a Flow in the current checkout.
- [ ] Open a commit that removed a Flow. Its filename appears with “Flow unavailable in this checkout” and the commit diff still opens.
- [ ] In a git repository with no committed Flow files, the page says “No commit has changed a Flow file yet.”

### The Flows and the Flow page

- [ ] The toolbar's **Overview**, and the app's name in the breadcrumb, open the Overview. The toolbar's **Changes** opens Changes.
- [ ] The previous and next arrows go through every Flow in order: the first Flow's previous arrow and the last Flow's next arrow are greyed out, and hovering an arrow names the Flow it goes to.
- [ ] The breadcrumb names the app, the Area and the Flow.
- [ ] The Flow page shows the Flow's goal, Actor, Trigger, what comes before it, its Steps and its Outcome, as the Flow file says. A Flow named under "Before it starts" opens when clicked.
- [ ] The header says "Last changed in" with the commit and how long ago, and "Changes not committed" when code one of the Flow's Anchors points to has changes not yet committed.
- [ ] The path picker shows "Main path", or "Variant" and the Variant's name. Its menu lists the main path first, then "Variants" under a line, each with only its name and its Steps (how many, and where a Variant leaves the main path). All rows have the same height; the path shown has a check and no filled background. Choosing a Variant shows its Steps and Outcome; a Variant link under a Step does the same.
- [ ] Clicking a Part opens it under its Step; clicking it again closes it.

### Navigation

- [ ] On a Flow page, clicking the Area in the breadcrumb opens "Areas of <app>": every Area of `areas.yaml`, each with "N of M written", its Flows, and its Flows to write as one line with a dashed mark ("<name> · still to write", or "N Flows still to write"), which opens nothing. The Flow shown is highlighted, with a check. Clicking another Flow opens it; **See all of <app> in the Overview** opens the Overview.
- [ ] Clicking the Flow's name in the breadcrumb opens "Flows in <Area>": each Flow of its Area with "Changed <how long ago>", or its Steps and Variants when git has not said. The Flow shown says "N Steps · M Variants" and "You are here". With Flows to write in the Area, **Map them with the agent** (or **Write it with the agent** for one) closes the menu and opens the pop-up with `/map-the-app`.
- [ ] A menu closes on Escape, on a click outside it, on a click on its place in the breadcrumb, and when a Flow in it is clicked. Only one menu is open at a time.
- [ ] The search icon in the toolbar, on the Overview, Changes and a Flow page, opens "Go to a Flow or Part" under the toolbar, with the box focused: every Flow with its Area, then every Part with the Flow it is in. Typing keeps only the names that have the text, in blue; a text no name has says "No Flow or Part is called “<text>”. It may still be waiting to be written."
- [ ] ↑ and ↓ move the highlighted row, Enter opens it, Escape or a click outside closes the box and puts the focus back on the search icon. Choosing a Flow opens its page at its top. Choosing a Part opens the Flow it is in, on the path where it first appears, with that Part open under its Step, in the middle of the view.

### Check by hand

- [ ] On a Flow page, **C** opens **Check by hand** and **R** goes back to **Read the Flow**. Clicking the two tabs does the same. While the note box has the focus, R and C type into it.
- [ ] Check by hand shows "Manual QA Check · <path>", how many QA Steps are left to check, a bar with one segment per QA Step, and "Prepare" with each setup line of the path's Manual QA Check. The tab line says "N of M QA Steps passed".
- [ ] The first QA Step not checked is open, with what to do, what to expect, **Passed**, **Failed**, **Could not perform** and a note box. Picking a result closes it with its result and its note, and opens the next QA Step not checked.
- [ ] `~/.revelio/<first commit of the app>/qa-results.json` holds each result picked, with its note. `npx revelio-ai view` shows the same results.
- [ ] With Check by hand open on a Flow, record a QA Result of that Flow in `npx revelio-ai view`: without a reload or a click, the Revelio view shows it, and the tab line's "N of M QA Steps passed" changes. **Start over** in the web view sets the QA Steps back to not checked here too.
- [ ] Clicking a QA Step already checked opens it again with its result picked. Changing its note and leaving the box saves the note.
- [ ] Choosing a Variant in the path picker shows its Manual QA Check.
- [ ] Once every QA Step has a result, the page says "<path> checked" and offers **Check the next path: <name>**, which opens that path's Manual QA Check.
- [ ] **Ask the agent to fix this**, under a failed QA Step, and **Ask the agent to fix the failed QA Steps** open the pop-up with what you did, expected and saw. Once handed over and the pop-up closed, the QA Step says where the prompt is and how to send it.
- [ ] **Open a terminal here** opens a terminal in the app's folder.
- [ ] **Start over** sets every QA Step of the path back to not checked, in the file too.
- [ ] In a folder that is not a git repo, Check by hand says results cannot be recorded yet, and offers no result.

### The buttons

- [ ] **Open the Flow file** opens `knowledge-base/flows/<flow>.yaml` beside the view.
- [ ] The commit id after "Last changed in" opens beside the view, in VS Code's changes editor, a tab named with the commit id, its subject and how many files it shows. It shows only the files whose change in that commit changed the Flow, each before and after the commit, coloured as code. Clicking it again opens it in that same group, not in a new one.
- [ ] An Anchor in an open Part opens its file beside the view, at its symbol. An Anchor whose symbol has moved opens the file at its top, with a warning saying so.
- [ ] **Ask the agent about this Part** opens the pop-up "Ask an agent about “<Part>”". The prompt ends with "your question goes here", which is not in what the agent gets.

### Hand a prompt to an agent

- [ ] The pop-up shows the prompt, then five places: Claude Code in a terminal, Claude Code VS Code extension, Codex in a terminal, Codex VS Code extension, Copy the prompt. The first time, the Claude Code extension is chosen; after that, the place used last, with **Last used**, in every window and after a reload.
- [ ] Choosing a Codex place changes `/map-the-app` to `$map-the-app` and says "As Codex will get it". With **Copy the prompt**, **Write it for** Claude Code or Codex does the same; a question about a Part is the same for every agent and has no **Write it for**.
- [ ] **Claude Code in a terminal** opens a VS Code terminal named Claude Code, in the app's folder, at the bottom of the window, with the whole prompt typed in and not sent, and asks for no permission, line breaks, “quotes” and `#` included. Try it with a failed QA Step and a Part question.
- [ ] **Claude Code VS Code extension** opens the Claude Code sidebar, not a tab in the editor, with the prompt typed in. **Codex in a terminal** opens a VS Code terminal named Codex, in the app's folder, that runs `codex` with an empty box: paste. **Codex VS Code extension** opens the Codex sidebar: paste. **Copy the prompt** opens nothing. Nothing is sent by any of them.
- [ ] After each of them the pop-up stays open, with a green check, what opened ("The prompt is copied" for **Copy the prompt**), "Nothing is sent until you send it." and numbered steps, then what to do if nothing opened. No VS Code notification shows. After a terminal opens, the keyboard types in the terminal, not in the pop-up. **Copy again** copies the prompt and says **Copied**. **Done**, the cross and Escape close it, and the card or the QA Step says where the prompt is.
- [ ] From a Part question, it says "Nothing is sent: your question isn’t finished yet." and to write the question at the end; from a failed QA Step, that the prompt has what you did, expected and saw; from a Bug in Bug or Feature?, that it asks for a plan; from Intended or a split, that it has the words to record.
- [ ] Open the pop-up, choose **Claude Code in a terminal**, rename every `claude` that `which -a claude` lists, then hand over (put the names back after): the pop-up says with a yellow mark that it didn’t open, why, where to paste the copied prompt, and shows the prompt. **Choose another place** goes back to the places; **Copy again** copies the prompt. Closing it leaves the card saying the prompt is copied.
- [ ] Disable the Claude Code extension and reload: its row says **Unavailable** and "It isn't installed in VS Code.", cannot be chosen, and **Install it** opens its page. With `codex` or `claude` not on this computer, those rows say so too. Enabling the extension while the pop-up is open makes its row available.
- [ ] Escape, the cross and **Cancel** close it and hand nothing over. While it is open, R and C do not change the Flow page's tab. In a short view, only the middle scrolls: the buttons stay in sight.

### Refresh

- [ ] Edit a Flow's `goal` in its file under `knowledge-base/flows/` and save: the view shows the new goal without being reopened.
- [ ] Change and save the code at one of a Flow's Anchors (inside the function it names, not elsewhere in the file): that Flow shows "Changes not committed".
- [ ] Commit that change: "Changes not committed" goes away and "Last changed in" shows the new commit.

### Reinstalling

- [ ] After `npm run package`, `code --install-extension revelio-*.vsix` and **Developer: Reload Window**, the Extensions view shows Revelio AI at the version now in `package.json`, and the view has the change.

## Supported VS Code versions

`engines.vscode` is `^1.105.0`, so forks that trail VS Code, such as Cursor, can install it. `@types/vscode` stays on the same minor version as `engines.vscode`, so the code cannot use an API that version lacks; `vsce` refuses to package if `@types/vscode` is newer. Raise both together.
