# Revelio AI, the VS Code extension

The extension shows an app's Knowledge base in a tab beside the code: its Flows, Areas and Parts, Manual QA Checks, Bug or Feature? and Changes. Words are as in [`GLOSSARY.md`](../../GLOSSARY.md).

**This file is not the Marketplace page.** The extension's **Details** page is the repo's root [`README.md`](../../README.md): `npm run readme` copies it into `dist/` before `vsce` packages. Change the root README to change the listing.

## Where things are

- `src/`: the extension host (Node, `vscode` API). `extension.ts` registers **Revelio: Open** and the status-bar button; `revelio-panel.ts` opens the view; `messages.ts` types every message between the two halves.
- `webview/src/`: the React pages. The CLI's web view (`npx revelio-ai view`) uses them too, through `browser.tsx`.
- `../../src/view/`: code both views share (QA Results, Casebook, activity, git changes, handoff).
- `test/integration/`: tests that run in a real VS Code.

## Commands

Run them from `packages/vscode-extension/`. The root `npm test` does not run these tests.

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests (vitest) |
| `npm run typecheck` | Types of the host, the webview and the integration tests |
| `npm run test:integration` | Builds, then tests in VS Code. Run it when `src/` changed |
| `npm run build` | Builds `dist/extension.js` and `dist/webview/` |
| `npm run package` | Bumps the patch version and makes `revelio-*.vsix` to install by hand |
| `npm run package:release` | Makes `revelio-release.vsix` for the release workflow, with no version bump |

## Read next

- [`DEVELOPING.md`](DEVELOPING.md): how the two halves talk, how to try a change in VS Code, and the *Manual QA* list.
- [`docs/e2e-vscode.md`](docs/e2e-vscode.md): how to drive a change in a real VS Code.
- [`../../docs/releasing.md`](../../docs/releasing.md): before you change a version or release.
