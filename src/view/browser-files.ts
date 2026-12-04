import fs from "node:fs";
import path from "node:path";
import { readGit } from "../change-git.js";
import type { KnowledgeBase, KnowledgeBaseRead } from "../knowledge-base.js";
import { definitionRanges } from "../symbols.js";
import { commitChanges } from "./commit-changes.js";

export class ViewError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function inside(root: string, file: string) {
  const relative = path.relative(root, file);
  return relative !== "" && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

function appFile(root: string, file: string) {
  const absolute = path.resolve(root, file);
  if (!inside(root, absolute) || !fs.existsSync(absolute) ||
      !inside(fs.realpathSync(root), fs.realpathSync(absolute)) || !fs.statSync(absolute).isFile())
    throw new ViewError(404, "This file is no longer in the app.");
  return absolute;
}

function anchors(kb: KnowledgeBase) {
  return Object.values(kb.parts).flatMap(part => (part?.anchors ?? []).map(anchor => anchor.at));
}

// Source is limited to the Flow files and Anchors the view actually offers.
export async function browserSource(root: string, query: URLSearchParams, { knowledgeBase: kb, problems }: KnowledgeBaseRead) {
  const flow = query.get("flow");
  const at = query.get("at");
  let file: string;
  let symbol: string | undefined;
  const flowFile = `knowledge-base/flows/${flow}.yaml`;
  if (flow && (Object.hasOwn(kb.flows, flow) || problems.some(problem => problem.file === flowFile))) file = flowFile;
  else if (at && anchors(kb).includes(at)) {
    const [name, target] = at.split("#");
    file = name!;
    symbol = target;
  } else throw new ViewError(404, "This Flow or Anchor is no longer in the Knowledge base.");

  const absolute = appFile(root, file);
  const text = fs.readFileSync(absolute, "utf8");
  const line = symbol && (await definitionRanges(file, text))?.find(def => def.name === symbol)?.start;
  return { file, absolute, text, line: line || 1, ...(symbol && !line && { warning: `Could not find ${symbol} in ${file}.` }) };
}

const diffOptions = ["--no-ext-diff", "--no-textconv", "--no-color"];

export function browserDiff(root: string, query: URLSearchParams, kb: KnowledgeBase) {
  const sha = query.get("sha");
  const files = query.getAll("file");
  if (sha !== null) {
    if (!/^(?:[a-f\d]{40}|[a-f\d]{64})$/i.test(sha)) throw new ViewError(400, "Choose a commit from Changes.");
    const commit = commitChanges(root, sha, files);
    const paths = [...new Set(commit.files.flatMap(file => [file.before, file.after].filter((p): p is string => !!p)))];
    const text = commit.parent
      ? readGit(root, "diff", ...diffOptions, commit.parent, sha, "--", ...paths)
      : readGit(root, "show", "--format=", ...diffOptions, sha, "--", ...paths);
    return { title: `${sha.slice(0, 7)} · ${commit.subject}`, text };
  }
  const [file] = files;
  if (!file || !anchors(kb).some(at => at.split("#")[0] === file) || !inside(root, path.resolve(root, file)))
    throw new ViewError(404, "Choose a changed file from a Flow.");
  let text = readGit(root, "diff", ...diffOptions, "HEAD", "--", file);
  if (!text && readGit(root, "ls-files", "--others", "--exclude-standard", "--", file)) {
    const source = fs.readFileSync(appFile(root, file), "utf8");
    text = source.includes("\0") ? "New binary file" : source.replace(/\n$/, "").split("\n").map(line => "+" + line).join("\n");
  }
  return { title: `${file} · not committed`, text };
}
