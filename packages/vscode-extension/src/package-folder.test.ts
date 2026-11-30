import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { packageFolder } from "./package-folder";

// An app folder with these files, each written with its content.
function app(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "revelio-app-"));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
  return root;
}

const stopHook = (command: string) => JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command }] }] } });

describe("packageFolder", () => {
  it("is the app's folder when Revelio is installed there", () => {
    const root = app({ "node_modules/revelio-ai/package.json": "{}" });
    expect(packageFolder(root)).toBe(root);
  });

  it("is the folder the Stop hook runs Revelio from, when Revelio is installed in a folder of the app", () => {
    const root = app({
      ".dogfood/node_modules/revelio-ai/package.json": "{}",
      ".claude/settings.json": stopHook('"$(git rev-parse --show-toplevel)/.dogfood/node_modules/.bin/revelio" stop-hook'),
    });
    expect(packageFolder(root)).toBe(path.join(root, ".dogfood"));
  });

  it("is the app's folder when the folder the Stop hook names is not there", () => {
    const root = app({ ".claude/settings.json": stopHook('"$(git rev-parse --show-toplevel)/web/node_modules/.bin/revelio" stop-hook') });
    expect(packageFolder(root)).toBe(root);
  });

  it("is the app's folder when it has no settings, or settings that are not JSON", () => {
    const empty = app({});
    expect(packageFolder(empty)).toBe(empty);
    const broken = app({ ".claude/settings.json": "{ not json" });
    expect(packageFolder(broken)).toBe(broken);
  });
});

it("finds a nested package from Codex hooks, including shell-quoted folder names", () => {
  const root = app({
    "web $app/node_modules/revelio-ai/package.json": "{}",
    ".codex/hooks.json": stopHook('"$(git rev-parse --show-toplevel)/web \\$app/node_modules/.bin/revelio" stop-hook --codex'),
  });
  expect(packageFolder(root)).toBe(path.join(root, "web $app"));
});
