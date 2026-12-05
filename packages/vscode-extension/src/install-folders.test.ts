import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { installFolder, packageFolders } from "./install-folders";

const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

// An app folder with these files, each empty.
function app(...files: string[]): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "revelio-install-"));
  made.push(root);
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), "");
  }
  return root;
}

describe("packageFolders", () => {
  it("is the app's folder alone when it has a package.json", () => {
    expect(packageFolders(app("package.json", "web/package.json"))).toEqual([""]);
  });

  it("is each folder of the app with a package.json when the app's folder has none, by path", () => {
    const root = app("web/package.json", "desktop/package.json", "apps/admin/package.json", "backend/main.py");
    expect(packageFolders(root)).toEqual(["apps/admin", "desktop", "web"]);
  });

  it("does not look in a folder below one with a package.json", () => {
    expect(packageFolders(app("web/package.json", "web/e2e/package.json"))).toEqual(["web"]);
  });

  it("does not look in node_modules or in a hidden folder", () => {
    const root = app("node_modules/react/package.json", ".dogfood/package.json", "web/package.json");
    expect(packageFolders(root)).toEqual(["web"]);
  });

  it("looks three folders deep, no deeper", () => {
    expect(packageFolders(app("a/b/c/package.json", "d/e/f/g/package.json"))).toEqual(["a/b/c"]);
  });

  it("is empty when no folder of the app has a package.json", () => {
    expect(packageFolders(app("backend/main.py"))).toEqual([]);
  });
});

describe("installFolder", () => {
  it("is a folder of the app with a package.json, from the app's root", () => {
    const root = app("web/package.json");
    expect(installFolder(root, "web")).toBe(path.join(root, "web"));
  });

  it("is nothing for a folder without a package.json, or outside the app", () => {
    const root = app("web/package.json", "backend/main.py");
    expect(installFolder(root, "backend")).toBeUndefined();
    expect(installFolder(root, "../web")).toBeUndefined();
    expect(installFolder(root, path.join(root, "web"))).toBeUndefined();
  });
});
