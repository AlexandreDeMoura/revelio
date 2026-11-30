// The knowledge base of the app open in VS Code, read by the same code as the web view's.
import { readKnowledgeBase } from "../../../src/read-knowledge-base.js";
import type { ExtensionMessage } from "./messages";

// `appRoot` is the folder open in VS Code, or undefined when none is.
export function knowledgeBaseMessage(appRoot: string | undefined, read = readKnowledgeBase): ExtensionMessage {
  return appRoot ? { type: "knowledgeBase", ...read(appRoot) } : { type: "noWorkspace" };
}
