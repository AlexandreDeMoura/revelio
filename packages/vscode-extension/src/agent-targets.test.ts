import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findCodex } from "../../../src/view/agent-targets.js";

let home: string;
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "revelio-targets-"));
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

const write = (file: string, mode?: number) => {
  const at = path.join(home, file);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, "", { mode });
  return at;
};

describe("findCodex", () => {
  it("finds codex on the PATH first, then where its installers put it", () => {
    const installed = write(".local/bin/codex", 0o755);
    expect(findCodex("linux", {}, home)).toBe(installed);
    const onPath = write("tools/codex", 0o755);
    expect(findCodex("linux", { PATH: path.dirname(onPath) }, home)).toBe(onPath);
  });

  it("leaves out a file that cannot run", () => {
    const file = write("tools/codex", 0o644);
    expect(findCodex("linux", { PATH: path.dirname(file) }, home)).not.toBe(file);
  });
});
