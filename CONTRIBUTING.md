# Contributing to Revelio

Thank you for looking. Revelio is young, and the most useful thing you can give it now is feedback.

- **Tried it?** Tell us what happened, good or bad. A bug goes in an [issue](https://github.com/AlexandreDeMoura/revelio/issues/new/choose). A question, an idea or a map you made goes in [Discussions](https://github.com/AlexandreDeMoura/revelio/discussions).
- **Want to change the code?** Open an issue first and say what you have in mind, so we can agree on it before you spend time on a pull request.
- **Before a pull request**, install the locked development dependencies with `npm ci` and `npm ci --prefix packages/vscode-extension`. Run `npm test` at the root to build the CLI, bundle its browser UI and test the package. Run `npm test --prefix packages/vscode-extension` for the shared pages and extension host.

The words Revelio uses (Flow, Area, Part, Anchor and the rest) are defined in [GLOSSARY.md](GLOSSARY.md). Code, skills and docs use them exactly as defined there.
