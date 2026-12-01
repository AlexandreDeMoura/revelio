---
name: write-a-flow
description: Write one Flow of the knowledge base in `knowledge-base/` from zero, with its Variants, Manual QA Checks and Parts. Use when the Builder asks to write or map a Flow or a code change affects a Flow that has no file yet.
---

# Write a Flow

A Flow is one goal an Actor pursues, from a trigger to an outcome they can observe. You write it by reading the code outward from the trigger, so that the Builder, who does not read the code, can follow it on screen and verify it by hand.

The format of every file, and how to word them, is in "The files" and "The words" of `../maintain-knowledge-base/SKILL.md`. Read both sections before step 1; every step below writes to that format.

## Steps

1. **Read what is written.** `knowledge-base/actors.yaml`, `areas.yaml` with every `flows_to_write` list, the names of the files under `flows/`, and the `name` and `is` of every Part under `parts/`.
2. **Name the Flow.** Settle its Actor, goal, trigger, outcome, Area and id. A Flow to write keeps the id of its entry, and its Area is the one the entry is listed under. Any other Flow takes an id that no file under `flows/` and no entry of `flows_to_write` has, in any Area. A Flow that already has a file under `flows/` is not written here: follow the `maintain-knowledge-base` skill for it. Add the Actor to `actors.yaml` or the Area to `areas.yaml` when missing. Then report the Flow: run the check command in your instructions with `progress --flow <id>` in place of `check`, where it says. It prints nothing and lets the Builder see in VS Code which Flow you write. If it fails, go on without it.
3. **Trace the code outward from the trigger.** Find the place in the code where the trigger happens: the button, the page, the endpoint, the schedule, the incoming event. Follow each call from there, across from the screen to the backend and into whatever runs later, until the outcome is something the Actor observes. Open every file on the way; a sentence you write describes a line you read, and words on screen are quoted as the code has them. Done when the trace reaches the outcome and you have listed every place on it where the code takes another path.
4. **Sort every other path.** Each place from step 3 where the code takes another path is one of:
   - a **Variant**: the Actor ends at a different outcome that the app answers on purpose, with a message, a screen or a state the code has for that case. It comes from a choice of theirs, a refusal or a failure;
   - a sentence inside a Step: the Actor still reaches the same outcome;
   - an **unanswered case**: the code has no answer for it, so the Actor is shown nothing or something untrue, is left with no way on, or loses something. Step 7 settles which of these warrant a Flag;
   - nothing: the Actor cannot observe it, or no sequence in the running app reaches it.
5. **Settle the Parts.** For each thing the system does on any path, reuse the Part whose `is` already covers that capability, adding Anchors for the places it lacks, and write a new Part only for a capability no Part covers. A thing the app stores, created or changed by a Step, is an Entity.
6. **Settle the preconditions**: everything that must be true before the trigger. One that another Flow brings about names that Flow, following "A precondition Flow" below.
7. **Settle the Flags.** Read `../maintain-knowledge-base/flags.md`. Go through every Step of the main path and of each Variant, every unanswered case, and every written Flow this one meets, and write a Flag for each behavior that meets its bar. Having none is an ordinary result.
8. **Write the files**: the Flow at `flows/<id>.yaml` with its Area in `area`, the main path, every Variant, one Manual QA Check per path and its Flags, and its Parts under `parts/`. A Manual QA Check is followed by someone who knows the app only from its screen: `setup` brings them from the preconditions to the moment before the trigger, each `do` is one thing to do on screen, each `expect` is what they then see, matching the `sees` of the Step it checks. When the trace showed that another written Flow says something the code does not do, correct that Flow too.
9. **Clear the Flow to write**, when the Flow was one: remove its entry from `flows_to_write`, then search `knowledge-base/flows/` for `flow_to_write: <id>` and turn each into `flow: <id>`.
10. **Run the Deterministic Check** with the check command in your instructions, and fix what it reports until it passes.
11. **Tell the Builder**, one line each: every Flow written, with its Variants; every Flow corrected; every Flow to write added, with why it was left unwritten; every Flag written, as "Tell the Builder" in `flags.md` says. Say "Variant", never "path", and name the Actor ("a Member") rather than saying "the Actor". When no Flow file existed before this session, these are the Builder's first Flows: say once what a Variant is, another way the Flow can end, like a refusal or a payment that fails. During a mapping session, if the mapping budget ran out, ask the Builder to start a new session for the remaining mapping work.

Done when every path the trace found is the main path, a Variant, a sentence in a Step, an unanswered case that step 7 settled, or unobservable; every Step with `system` names a Part whose Anchors point at the code you read for it; every precondition Flow is written or listed; no entry or `flow_to_write` names a Flow you wrote; and the Deterministic Check passes.

## A precondition Flow

The Flow a precondition names is in one of three states:

- **It has a file**: write `flow: <flow>`.
- **It is a Flow to write, or the knowledge base does not name it**: inspect it. Find its trigger in the code and read far enough to list its own preconditions.
  - When you are confident that none of its preconditions needs a Flow without a file, write it too: steps 2 to 10 for that Flow, then `flow:` in the Flow you came from.
  - Otherwise, or in doubt, leave it: write `flow_to_write: <id>` and add its entry to `flows_to_write`, following "A Flow to write" in the Maintain skill.
- A Flow written on the way is the end of the line: when writing it shows that it needs an unwritten Flow after all, that one becomes a Flow to write, uninspected.

**When mapping, the budget is five Flows per session**, including precondition Flows. When maintaining the Knowledge base after an app change, finish all Flows affected by the task. Once five Flows have been written, record any additional, unaffected precondition as a Flow to write.
