# Mapping record

Inventory taken at commit `0ae6452b16d82faece4728fcfdd9989e83ddb22e` (full id): 4 commands, 3 skills, 3 pages, 4 endpoints, 2 incoming events, 3 maintainer scripts.
Pilot: waiting for the Builder

## Areas

| Area | Is | Flows, roughly | Such as | State |
|---|---|---|---|---|
| Setup | Installing Revelio in an app, upgrading it and removing it. | 5 | Install Revelio; Remove Revelio | not gone into |
| Mapping | An agent writing the knowledge base from zero with you, one Area at a time. | 6 | Take the inventory; Write a Flow; Finish the mapping | in progress |
| Keeping it true | The knowledge base updated and checked after every code change. | 4 | Update the knowledge base after a code change; Check the knowledge base; Agent sent back by a failing check | not gone into |
| Web view | Reading the Knowledge base and checking Flows by hand in the browser. | 8 | Open the web view; See what changed; Check a Flow by hand | in progress |
| VS Code | Reading the Knowledge base in the Revelio view beside the app's code. | 6 | Read a Flow in VS Code; Follow the mapping in VS Code; Check a Flow by hand in VS Code | done |
| Maintainer tools | Publishing a new version of Revelio, and trying the web view on a made-up app. | 2 | Release a version; Try the web view on the demo app | not gone into |

## Entry points

An Entry point is a page, an endpoint, a scheduled job or an incoming event: a place where someone or something outside the app starts something in it. Revelio is a command-line tool with Codex and Claude Code skills, so its Entry points also include commands, skills and maintainer scripts. It has no scheduled job.

| Kind | Entry point | In | Area | Belongs to |
|---|---|---|---|---|
| command | revelio init (npx revelio-ai init, in the folder with the app's package; --shared is still accepted) | src/cli.ts | Setup | Flow: install-revelio; the rest not looked at yet |
| command | npm init revelio (the create-revelio package, which adds revelio-ai to the app, then runs its init) | packages/create-revelio/cli.js | Setup | Flow: install-revelio, Variants npm-init and npm-init-stops |
| command | revelio uninstall (npx revelio-ai uninstall) | src/cli.ts | Setup | not looked at yet |
| command | revelio check (npx revelio-ai check) | src/cli.ts | Keeping it true | not looked at yet |
| command | revelio view [--port] (npx revelio-ai view) | src/cli.ts | Web view | Flow: open-the-web-view |
| command | Revelio: Open (also the Revelio button in the status bar) | packages/vscode-extension/src/extension.ts | VS Code | Flow: read-a-flow-in-vs-code |
| skill | /map-the-app | skills/map-the-app/SKILL.md | Mapping | Flow: map-the-first-area, Flow: carry-on-the-mapping, Flow to write: finish-the-mapping |
| skill | write-a-flow | skills/write-a-flow/SKILL.md | Mapping | Flow: write-a-flow; also used by Keeping it true for affected Flows without a file |
| skill | maintain-knowledge-base | skills/maintain-knowledge-base/SKILL.md | Keeping it true | Flow: update-the-knowledge-base-after-a-code-change, Flow: correct-the-knowledge-base |
| event | Codex or Claude Code Stop event, through revelio stop-hook | src/cli.ts | Keeping it true | not looked at yet |
| page | / (the Overview) | packages/vscode-extension/webview/src/app.tsx | Web view | Flow: open-the-web-view, Flow to write: search-the-knowledge-base, Flow: open-a-flow-to-write, Flow: switch-the-theme |
| page | /?page=changes (Changes) | packages/vscode-extension/webview/src/app.tsx | Web view | Flow: see-what-changed, Flow to write: search-the-knowledge-base |
| page | /?flow=<id> (a Flow's page) | packages/vscode-extension/webview/src/app.tsx | Web view | Flow: read-a-flow, Flow to write: see-where-a-part-lives-in-the-code, Flow to write: search-the-knowledge-base, Flow: check-a-flow-by-hand |
| page | Overview in the Revelio tab | packages/vscode-extension/webview/src/overview-page.tsx | VS Code | Flow: read-a-flow-in-vs-code, Flow: follow-the-mapping-in-vs-code, Flow: go-to-a-flow-or-part-in-vs-code |
| page | A Flow page in the Revelio tab | packages/vscode-extension/webview/src/flow-page.tsx | VS Code | Flow: read-a-flow-in-vs-code, Flow: go-to-a-flow-or-part-in-vs-code, Flow: see-where-a-part-lives-in-vs-code |
| page | Check by hand in the Revelio tab | packages/vscode-extension/webview/src/check-by-hand.tsx | VS Code | Flow: check-a-flow-by-hand-in-vs-code |
| page | Changes in the Revelio tab | packages/vscode-extension/webview/src/changes-page.tsx | VS Code | Flow: see-what-changed-in-vs-code, Flow: go-to-a-flow-or-part-in-vs-code |
| page | Bug or Feature? in the Revelio tab | packages/vscode-extension/webview/src/bug-or-feature.tsx | VS Code | Flow: judge-cases-in-vs-code, Flow: follow-up-a-ruling-in-vs-code |
| page | Casebook in the Revelio tab | packages/vscode-extension/webview/src/bug-or-feature.tsx | VS Code | Flow: find-a-case-again-in-vs-code, Flow: follow-up-a-ruling-in-vs-code |
| event | The agent reports what it is working on | src/view/activity-message.ts | VS Code | Flow: follow-the-mapping-in-vs-code |
| event | The browser saves a QA Result for the same checkout | packages/vscode-extension/src/personal-file-watch.ts | VS Code | Flow: check-a-flow-by-hand-in-vs-code, Variant shared-results |
| endpoint | GET /api/view | src/view.ts | Web view | Flow: open-the-web-view, Flow: check-a-flow-by-hand |
| endpoint | GET /api/changes | src/view.ts | Web view | Flow: see-what-changed |
| endpoint | GET /api/source | src/view.ts | Web view | Flow to write: see-where-a-part-lives-in-the-code |
| endpoint | GET /api/diff | src/view.ts | Web view | Flow: see-what-changed |
| endpoint | POST /api/terminal | src/view.ts | Web view | Flow: check-a-flow-by-hand, Flow: open-a-flow-to-write |
| endpoint | GET /api/data | src/view.ts | Web view | no Flow: serves earlier clients that read the Knowledge base and QA Results together |
| endpoint | POST /api/result | src/view.ts | Web view | Flow: check-a-flow-by-hand |
| endpoint | POST /api/note | src/view.ts | Web view | Flow: check-a-flow-by-hand, Variant edit-note |
| endpoint | POST /api/result-reset | src/view.ts | Web view | Flow: check-a-flow-by-hand, Variant start-over |
| event | A version tag pushed to GitHub | .github/workflows/release.yml | Maintainer tools | not looked at yet (unsure it is an Area of the app rather than Revelio's own housekeeping: settle when Maintainer tools is gone into) |
| script | npm run demo | scripts/demo.mjs | Maintainer tools | not looked at yet |
| script | npm run build (also npm run grammars, and prepack before npm pack) | package.json, scripts/copy-grammars.mjs | | no Flow: a build step for Revelio's developers, no Actor observes an outcome of their own |
| script | npm test | package.json | | no Flow: runs Revelio's automated tests for its developers |
