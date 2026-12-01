import fs from "node:fs";
import { expect, test } from "vitest";
import { stringify } from "yaml";
import { runDeterministicCheck } from "./deterministic-check.js";
import { readFlags } from "./flags.js";
import { readKnowledgeBase } from "./read-knowledge-base.js";
import { hostRepo, partWithAnchor } from "./testing/host-repo.js";

// The agent copies the shape of a Flag from these examples.
const examples = [
  ...fs
    .readFileSync(new URL("../skills/maintain-knowledge-base/flags.md", import.meta.url), "utf8")
    .matchAll(/```yaml\n([\s\S]*?)```/g),
].map((match) => match[1]!);

const deleteAThread = stringify({
  name: "Delete a thread",
  area: "chat",
  actor: "member",
  goal: "Get rid of a thread.",
  trigger: "The Member opens a thread's menu.",
  outcome: "The thread is gone.",
  steps: [
    { id: "delete", does: "Clicks Delete.", sees: "The row leaves the list at once.", system: "The app deletes the thread.", parts: ["thread-deletion"] },
  ],
  qa: { setup: ["Sign in."], steps: [{ id: "delete", do: "Click Delete.", expect: "The row leaves the list at once." }] },
});

test("the Flag and the Two-context case in the skill pass the Deterministic Check and can each give a Case", async () => {
  expect(examples).toHaveLength(2);
  const [flag, twoContexts] = examples as [string, string];
  for (const flags of [flag, flag + twoContexts]) {
    const root = hostRepo({
      "knowledge-base/actors.yaml": "member:\n  name: Member\n  is: A signed-in person.\n",
      "knowledge-base/areas.yaml": "chat:\n  name: Chat\n  is: Talking to an agent.\n",
      "knowledge-base/flows/delete-a-thread.yaml": deleteAThread + flags,
      "knowledge-base/parts/thread-deletion.yaml": partWithAnchor("web/src/menu.tsx", "screen"),
      "web/src/menu.tsx": "",
    });

    expect(await runDeterministicCheck(root)).toEqual([]);
    expect(readFlags(readKnowledgeBase(root).knowledgeBase).readable).toMatchObject([{ flow: "delete-a-thread", missing: [] }]);
  }
});
