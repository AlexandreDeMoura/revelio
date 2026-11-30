import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { macScript } from "./browser-terminal.js";

test.skipIf(process.platform === "win32")("the file Terminal runs gives the agent the prompt as it is, in the app's folder, then removes itself", () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "revelio it's an app-")));
  const agent = path.join(root, "my claude");
  fs.writeFileSync(agent, '#!/bin/sh\npwd\nprintf "%s|" "$@"\n', { mode: 0o700 });
  const prompt = "I saw: “x” \"y\" 'z'\n\n$HOME `id` !! \\ 100%\n\n";
  const file = macScript(root, [agent, "--prefill", prompt]);
  expect(fs.statSync(file).mode & 0o777).toBe(0o700);

  const out = execFileSync(file, { encoding: "utf8", env: { ...process.env, SHELL: "/usr/bin/true", TERM: "dumb" } });

  expect(out.slice(out.indexOf(root))).toBe(`${root}\n--prefill|${prompt}|`);
  expect(fs.existsSync(path.dirname(file))).toBe(false);
  fs.rmSync(root, { recursive: true });
});
