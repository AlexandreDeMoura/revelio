import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import type { CasebookEntry } from "./case.js";
import { casebookFile, changeCasebook, readCasebook } from "./casebook.js";
import { caseEntry } from "./testing/cases.js";
import { commitAll, hostRepo } from "./testing/host-repo.js";

const emptyFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kb-home-")), ".revelio", "app", "casebook.json");
const bug: CasebookEntry = { ...caseEntry, ruling: { kind: "bug", severity: "high" } };

describe("the Casebook file", () => {
  test("is beside the QA Results, the same in every clone, and nowhere without a commit", () => {
    const root = hostRepo({ "a.txt": "a" });
    expect(casebookFile(root, "/home/b")).toBeUndefined();
    const first = commitAll(root, "first");
    expect(casebookFile(root, "/home/b")).toBe(path.join("/home/b", ".revelio", first, "casebook.json"));
  });

  test("is empty before the first Case is judged", () => {
    expect(readCasebook(emptyFile())).toEqual({});
  });

  test("keeps a Ruling and its snapshot, then takes it back", () => {
    const file = emptyFile();
    expect(changeCasebook(file, "one", bug, null)).toBe(true);
    expect(changeCasebook(file, "two", caseEntry, null)).toBe(true);
    expect(readCasebook(file)).toEqual({ one: bug, two: caseEntry });
    expect(changeCasebook(file, "one", null, bug.date)).toBe(true);
    expect(readCasebook(file)).toEqual({ two: caseEntry });
  });

  test("keeps a Case whose id is a name JavaScript objects have", () => {
    const file = emptyFile();
    for (const id of ["__proto__", "constructor"]) expect(changeCasebook(file, id, bug, null)).toBe(true);
    expect(Object.entries(readCasebook(file))).toEqual([["__proto__", bug], ["constructor", bug]]);
    expect(changeCasebook(file, "toString", null, null)).toBe(true);
  });

  test("keeps a Case whose Part has no sentence yet, and refuses one it could not read again", () => {
    const file = emptyFile();
    const unfinished = { ...bug, seen: { ...bug.seen, parts: [{ ...bug.seen.parts[0]!, is: "" }] } };
    expect(changeCasebook(file, "one", unfinished, null)).toBe(true);
    expect(() => changeCasebook(file, "two", { ...bug, seen: {} } as CasebookEntry, null)).toThrow();
    expect(readCasebook(file)).toEqual({ one: unfinished });
  });

  test("keeps the severity the mapper expected, and refuses one it could not read again", () => {
    const file = emptyFile();
    const rated = { ...bug, seen: { ...bug.seen, severity: "high" as const } };
    expect(changeCasebook(file, "one", rated, null)).toBe(true);
    expect(() => changeCasebook(file, "two", { ...bug, seen: { ...bug.seen, severity: "urgent" } } as unknown as CasebookEntry, null)).toThrow();
    expect(readCasebook(file)).toEqual({ one: rated });
  });

  // Another window may have judged the Case since this one read the Casebook.
  test("refuses a change made from an entry that is no longer the one kept", () => {
    const file = emptyFile();
    changeCasebook(file, "one", bug, null);
    const other: CasebookEntry = { ...caseEntry, date: "2026-12-02T09:00:00.000Z", ruling: { kind: "intended" } };
    expect(changeCasebook(file, "one", other, null)).toBe(false);
    expect(changeCasebook(file, "one", null, other.date)).toBe(false);
    expect(readCasebook(file)).toEqual({ one: bug });
  });

  test("two views cannot both replace the same Ruling while their writes overlap", () => {
    const file = emptyFile();
    changeCasebook(file, "one", caseEntry, null);
    const read = fs.readFileSync;
    const competing = { ...caseEntry, date: "2026-12-03T11:00:00Z" };
    const intended: CasebookEntry = { ...caseEntry, date: "2026-12-03T10:00:00Z", ruling: { kind: "intended" } };
    let otherSaved = false;
    const spy = vi.spyOn(fs, "readFileSync").mockImplementationOnce((...args) => {
      const current = read(...args);
      try { otherSaved = changeCasebook(file, "one", competing, caseEntry.date); }
      catch (error) { expect((error as Error).message).toContain("Another view is saving"); }
      return current;
    });
    try {
      const saved = changeCasebook(file, "one", intended, caseEntry.date);
      expect([saved, otherSaved].filter(Boolean)).toHaveLength(1);
      expect(readCasebook(file).one).toEqual(saved ? intended : competing);
    } finally { spy.mockRestore(); }
  });

  test("keeps the follow-up of a Ruling, and refuses a change that has not seen it", () => {
    const file = emptyFile();
    changeCasebook(file, "one", bug, null);
    const followed: CasebookEntry = { ...bug, followUp: { date: "2026-12-01T10:00:00.000Z", prompt: "", handedTo: "claudeExt" } };
    expect(changeCasebook(file, "one", followed, bug.date)).toBe(true);
    expect(readCasebook(file)).toEqual({ one: followed });
    expect(changeCasebook(file, "one", null, bug.date)).toBe(false);
    expect(changeCasebook(file, "one", bug, followed.followUp!.date)).toBe(true);
    expect(readCasebook(file)).toEqual({ one: bug });
  });

  test.each([
    ["not JSON", "{"],
    ["not a Casebook", "[]"],
    ["an entry without its snapshot", JSON.stringify({ cases: { one: { date: bug.date } } })],
    ["an entry with a Ruling it does not know", JSON.stringify({ cases: { one: { ...bug, ruling: { kind: "maybe" } } } })],
    ["an entry with a Walkthrough that is not a list", JSON.stringify({ cases: { one: { ...bug, seen: { ...bug.seen, walkthrough: { steps: "x", moment: "y" } } } } })],
    ["an entry with a follow-up that names no place it knows", JSON.stringify({ cases: { one: { ...bug, followUp: { date: bug.date, handedTo: "fax" } } } })],
    ["an entry with a prompt that is not text", JSON.stringify({ cases: { one: { ...bug, followUp: { date: bug.date, prompt: 1 } } } })],
    ["an entry with a follow-up with no date", JSON.stringify({ cases: { one: { ...bug, followUp: { prompt: "x" } } } })],
    ["an entry with no date", JSON.stringify({ cases: { one: { ...bug, date: "soon" } } })],
  ])("is never written over when it is %s", (_what, content) => {
    const file = emptyFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    expect(() => readCasebook(file)).toThrow();
    expect(() => changeCasebook(file, "two", bug, null)).toThrow();
    expect(fs.readFileSync(file, "utf8")).toBe(content);
  });
});
