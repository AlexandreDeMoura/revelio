import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { recordActivity } from "./activity.js";
import { saveKnowledgeBaseVersion } from "./history.js";
import { type Problem, runDeterministicCheck } from "./deterministic-check.js";

// What both agents read from a Stop hook's stdout: `decision: "block"` sends
// the agent back with `reason`; `systemMessage` is shown to the Builder.
export type Answer = { decision: "block"; reason: string } | { systemMessage: string };

export function problemLines(problems: Problem[]): string {
  return problems
    .map((problem) =>
      "file" in problem
        ? `  ✗ ${problem.file}: ${problem.wrong}`
        : `  ✗ Part ${problem.part}, Anchor "${problem.anchor}": ${problem.wrong} (${problem.at})`,
    )
    .join("\n");
}

// Runs the Deterministic Check when the agent tries to stop. A failing check
// sends the agent back once; if it still fails when the agent stops again,
// the agent is let go and the Builder is shown what is left. `sentBackAlready`
// is the host’s `stop_hook_active`, and `session` its `session_id`. The check and the stop are
// recorded for the Overview in VS Code; a stop that is sent back is not one.
export async function stopHook(repoRoot: string, sentBackAlready: boolean, home = os.homedir(), session?: string, agent?: "codex"): Promise<Answer | undefined> {
  // A host that ran `init` before writing its first Flow has nothing to check.
  const exists = fs.existsSync(path.join(repoRoot, "knowledge-base"));
  const failing = exists ? await whatFails(repoRoot) : undefined;
  try { saveKnowledgeBaseVersion(repoRoot, home); } catch {
    // Personal history must never change the Stop hook's answer.
  }
  const by = { by: "stop-hook" as const, ...(session && { session }), ...(agent && { agent }) };
  if (failing) recordActivity(repoRoot, home, { ...by, event: "check", passed: false, problems: failing.problems });
  else if (exists) recordActivity(repoRoot, home, { ...by, event: "check", passed: true, problems: 0 });
  if (!failing || sentBackAlready) recordActivity(repoRoot, home, { ...by, event: "stopped" });
  if (!failing) return undefined;
  // No command is suggested to the Builder: it runs in the folder with the
  // package, and the agent knows which one from its instruction line.
  if (sentBackAlready) {
    return {
      systemMessage:
        "Revelio: the knowledge base still fails its check and the agent stopped without fixing it. " +
        `Ask it to fix the knowledge base.\n\n${failing.lines}`,
    };
  }
  return {
    decision: "block",
    reason:
      `The knowledge base fails its Deterministic Check.\n\n${failing.lines}\n\n` +
      "Repair the knowledge base now: follow the maintain-knowledge-base skill to make it true again.\n\n" +
      "This is the one time you are sent back. When you stop again you will be let go whatever the check says, " +
      "and the Builder will be shown whatever still fails. That is not leave to stop with the check failing: " +
      "it only means nothing will ask you again, so the repair has to happen in this turn. " +
      "If something here cannot be fixed, tell the Builder exactly what is still failing and why before you stop, " +
      "and do not tell them the hook will keep blocking.",
  };
}

// A file the check cannot read is a failure like any other: the agent is the
// one who can repair it.
async function whatFails(repoRoot: string): Promise<{ lines: string; problems: number } | undefined> {
  try {
    const problems = await runDeterministicCheck(repoRoot);
    return problems.length === 0 ? undefined : { lines: problemLines(problems), problems: problems.length };
  } catch (error) {
    return { lines: `  ✗ The check could not run: ${(error as Error).message}`, problems: 1 };
  }
}
