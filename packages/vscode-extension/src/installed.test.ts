import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { revelioInstalled } from "./installed";

const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

function folder(...files: string[]): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "revelio-installed-"));
  made.push(root);
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), "");
  }
  return root;
}

const skill = ".claude/skills/map-the-app/SKILL.md";

describe("revelioInstalled", () => {
  it("says yes when the app has the skill that maps it", () => {
    expect(revelioInstalled(folder(".git/HEAD", skill))).toBe(true);
  });

  it("says no when the app has none, even with the package added and init not run", () => {
    expect(revelioInstalled(folder(".git/HEAD", "node_modules/revelio-ai/package.json"))).toBe(false);
  });

  it("looks up to the root of the git repo, where init writes the skills", () => {
    const root = folder(".git/HEAD", skill, "apps/web/package.json");
    expect(revelioInstalled(path.join(root, "apps/web"))).toBe(true);
  });

  it("does not look above the git repo", () => {
    const root = folder(skill, "app/.git/HEAD");
    expect(revelioInstalled(path.join(root, "app"))).toBe(false);
  });

  it("takes the .git file of a worktree as the root of the repo", () => {
    const root = folder(skill, "tree/.git");
    expect(revelioInstalled(path.join(root, "tree"))).toBe(false);
  });

  it("looks only in the folder outside a git repo", () => {
    const root = folder(skill, "app/package.json");
    expect(revelioInstalled(path.join(root, "app"))).toBe(false);
  });
});
