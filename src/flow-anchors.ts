import path from "node:path";
import { parse } from "yaml";
import type { KnowledgeBase } from "./knowledge-base.js";

export type FlowAnchor = { file: string; symbol?: string; part: string };
export type FlowAnchors = Record<string, FlowAnchor[]>;

export function knowledgeBaseAnchors(kb: KnowledgeBase): FlowAnchors {
  return Object.fromEntries(Object.entries(kb.flows).map(([id, flow]) => {
    const steps = flow?.paths.flatMap((path) => path.steps) ?? [];
    return [id, anchorsOf(steps, (part) => kb.parts[part]?.anchors ?? [])];
  }));
}

const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" ? value as Record<string, unknown> : {};
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

// A saved Knowledge base version may have unreadable files. Read the others.
export function flowAnchors(files: Map<string, string>): FlowAnchors {
  const flows: Record<string, Record<string, unknown>> = {};
  const parts: Record<string, Record<string, unknown>> = {};
  for (const [file, text] of files) {
    const match = /^(flows|parts)\/(.*)\.yaml$/.exec(file);
    if (!match) continue;
    try { (match[1] === "flows" ? flows : parts)[match[2]!] = object(parse(text)); } catch { /* keep what can be read */ }
  }
  return Object.fromEntries(Object.entries(flows).map(([id, flow]) => {
    const steps = [...array(flow.steps), ...array(flow.variants).flatMap(variant => array(object(variant).steps))];
    return [id, anchorsOf(steps, (part) => array(parts[part]?.anchors))];
  }));
}

function anchorsOf(steps: unknown[], anchors: (part: string) => unknown[]): FlowAnchor[] {
  const used = new Set(steps.flatMap(step => array(object(step).parts)).filter((id): id is string => typeof id === "string"));
  return [...used].flatMap(part => anchors(part).flatMap(anchor => {
    const at = object(anchor).at;
    if (typeof at !== "string") return [];
    const [file = "", symbol] = at.split("#");
    // Changes to Knowledge base files are absent from Changes, including those named by an Anchor.
    if (!file || file.startsWith("knowledge-base/") || path.isAbsolute(file) || file.split("/").includes("..")) return [];
    return [{ file, ...(symbol ? { symbol } : {}), part }];
  }));
}
