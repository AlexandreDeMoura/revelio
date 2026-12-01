---
name: maintain-knowledge-base
description: Write or update the Flows affected by your app code changes, before finishing the same task. Also use when the Builder says the knowledge base reads wrong, asks to change one of its Flows, Parts or Areas, or decides that a behavior of the app is meant.
---

# Maintain the knowledge base

`knowledge-base/` at the repo root describes this app so that the Builder, who does not read the code, can understand it. After a code change it must be true again: every sentence describes what the app now does, and every Anchor points to code that exists.

## Steps

1. **List the code you changed**: every file outside `knowledge-base/` you added, edited, renamed or deleted in this session (`git status`, `git diff`).
2. **Find the Parts it touches.** Search `knowledge-base/parts/` for the path of each changed file. Add any Part whose capability you changed through a file it has no Anchor in yet.
3. **Trace the behavior changed by the task.** For each change, identify the Actor, trigger and outcome. Check the written Flows and the Areas’ lists of Flows to write, including when a changed Part is shared. An internal refactor can require an Anchor update while all Flow descriptions still hold.
4. **Update the Parts** from step 2. Point their Anchors at the current code and describe the capability each now provides.
5. **Update every written Flow whose behavior changed.** Re-read its main path and Variants against the code. Update the affected trigger, preconditions, Steps, outcomes and Manual QA Checks. Edit a shared Part’s other Flows only where the task changes what their descriptions or checks should say. If the task removed a Flow, remove its file and repair references to it.
6. **Write every affected Flow that lacks a file**, including a new goal or a fix inside an existing Flow to write. Follow `write-a-flow` now, reusing the existing id when present. Finish these Flows in this task without asking the Builder to start or approve a separate mapping session. Leave unrelated Flows to write for mapping.
7. **Bring the Flags in line**, following "Keep the Flags current" in `flags.md`: every Flag the task can have touched, in any Flow, and every behavior that warrants one in the Flows you re-read. A task that changes nothing an Actor can observe ends here with their references repaired.
8. **Run the Deterministic Check** with the check command in your instructions and fix what it reports.
9. **Tell the Builder** which Flows you wrote, updated or removed, what changed for the people using the app, and the Flags you wrote or removed, as "Tell the Builder" in `flags.md` says.

Finish the task with the app change and its Knowledge base edits ready for the same commit. Follow the Builder’s staging and commit instructions.

## Correct the Knowledge base

The Builder read the knowledge base, or followed a Manual QA Check, and says that something in it is wrong, asks to change it, or decides that a behavior is meant. The steps above follow a code change; these follow what the Builder said.

1. **Find what they mean**: the Flow, Variant, Step, Manual QA Check, Part or Area. Ask, in one line, only when two readings of their words lead to different edits.
2. **Read the code it describes again**, from the Anchors of its Parts, before you edit a word.
3. **Sort each remark**, and act on it:
   - **The code does something else than the words say**: correct every field that says it. A Variant repeats the Steps it shares with the main path, so the same edit is often needed in both, and in the Manual QA Check of every path whose Steps changed. The corrected behavior may itself warrant a Flag.
   - **The code does what the words say, and the Builder expected something else**: the words stay true to the code. Tell the Builder what the app does, where on screen, and ask whether to change the app. When they leave that for later, write a Flag.
   - **The Builder says a behavior is meant**: record their decision, following "Record a decision" in `flags.md`.
   - **It is true and reads badly**, too long, too vague or badly named: reword it.
   - **The Flows or Areas are cut wrong**: do what the Builder asks. A Flow renamed changes its `name` and keeps its id. A Flow split keeps its id for the goal it opened with, and the rest is written with `write-a-flow`. Two Flows merged keep one id. A Flow removed, or merged into another, loses its file: point every precondition that named it at the Flow that now brings it about, or turn it into a plain sentence, and remove each Part no Step names any more. A Flag follows the behavior it is on to its new Flow or Step, with its id.
4. **Look for the same mistake elsewhere.** When it comes from how the knowledge base was written (a habit of wording, a kind of Variant left out, Flows cut too fine), read every Flow for it and correct each one.
5. **Bring the Mapping record in line**, when there is one: its Entry points' rows and its Areas.
6. **Bring the Flags in line** on every Flow you edited, and those that cite one, following "Keep the Flags current" in `flags.md`.
7. **Run the Deterministic Check** with the check command in your instructions, and fix what it reports until it passes.
8. **Tell the Builder**, one line each: every change, the other Flows you corrected for the same mistake, every behavior they expected to be otherwise, and the Flags you wrote or removed, as "Tell the Builder" in `flags.md` says.

Done when each remark is an edit, a Flag or a question to the Builder, every Flow was read for a mistake of step 4, nothing names a Flow or Part that is gone, and the Deterministic Check passes.

## The files

An id is a file name without `.yaml`, in lower case with dashes.

| File | Holds |
|---|---|
| `actors.yaml` | Each Actor by id: `name`, `is`. |
| `areas.yaml` | Each Area by id: `name`, `is`, and its Flows to write under `flows_to_write`. |
| `flows/<flow>.yaml` | One Flow: its Area, its main path, its Variants and their Manual QA Checks, and its Flags. |
| `parts/<part>.yaml` | One Part and its Anchors. An Entity is a Part. |

### A Flow to write

A Flow the app has and nobody has written yet. It is an entry under its Area in `areas.yaml`, and that entry is the only place it lives: it has no file under `flows/`.

```yaml
chat:
  name: Chat
  is: Talking to an agent in a thread.
  flows_to_write:
    start-a-thread:
      name: Start a thread
      is: A Member opens a thread with an agent and sends a first message.
```

- Read every `flows_to_write` list first. Reuse an existing entry and its id. For a Flow affected by the current app task, complete step 6 above.
- Otherwise add the entry under the Area the Flow belongs to, adding the Area with its `name` and `is` when `areas.yaml` lacks it.
- `is` is one sentence: who does what, to what end, including any behaviour your change added.
- An id is used once across the whole app: by one entry under one Area, and never by a Flow that has a file.

### A Part

```yaml
name: Tool approval
is: Stops the agent before it runs a tool marked "needs approval" and checks the answer.
anchors:
  - label: The tool step and its buttons
    at: web/src/chat/tool-step.tsx#ToolStep
    side: screen
```

- A Part is one capability the Builder would name in conversation, whatever layers of code it spans, so one Part carries Anchors on both sides.
- `at` is `path#Symbol`: the path from the repo root, then a function, class, constant or type defined at the top level of that file, or `Class.member` for a member. The symbol must be defined exactly once in the file. Without `#Symbol` the Anchor points at the whole file.
- `side` is `screen` or `backend`.
- `label` says in the Builder's words what that place in the code is for.

### An Entity

A Part that is a thing the app stores and keeps between visits, such as a thread or a run, where any other Part is something the app does. It is a Part file with two more fields:

```yaml
name: Run
entity: true
is: One piece of agent work on a thread, with how it ended.
relations:
  - belongs to one thread
  - belongs to one user
anchors:
  - label: The stored record
    at: backend/app/runtime/runs/models.py#RunDB
    side: backend
```

- Its Anchors point to where the stored record is defined.
- `relations` says in plain words, one sentence each, how it relates to other Entities. Only an Entity has `relations`; an Entity related to none leaves the field out.
- The Step that creates or changes the stored thing names the Entity in `parts`, like any Part.

### A Flow

```yaml
name: Approve a tool call
area: chat
actor: member
goal: Let the agent run a tool after seeing what it is about to do.
trigger: The agent decides to call a tool marked "needs approval".
outcome: The tool has run and the agent has finished its reply.
preconditions:
  - The Member is signed in.
  - flow_to_write: start-a-thread
    so_that: A thread with that agent is open.
steps:
  - id: decide
    does: Clicks Approve.
    sees: Both buttons lock.
    system: The browser sends the decision.
    parts: [tool-approval]
qa:
  setup:
    - Sign in as a Member.
  steps:
    - id: approve
      do: Click Approve.
      expect: Both buttons lock.
variants:
  - id: deny
    name: The Member denies the call
    diverges_at: decide
    when: The Member clicks Deny instead of Approve.
    outcome: The tool was never run.
    steps: []
    qa: { setup: [], steps: [] }
```

- `area` is the id of the Flow's Area in `areas.yaml`. Every Flow file sits directly under `flows/`, whatever its Area, so a Flow's id is its file name and is used once across the whole app. To move a Flow to another Area, change `area` and nothing else.
- A Step is one moment: `does` (the Actor acts), `sees` (what is on screen), `system` (what the system does). Any may be absent, never all three. A new Step starts whenever the Actor acts or the system does a distinct thing.
- A Step with `system` names at least one Part in `parts`. Steps never point to code; only Anchors do.
- When a Step's `system` describes something no Part covers, add a Part file for it.
- A Variant starts at the Step named by `diverges_at` and lists its own Steps through to its own `outcome`. It never rejoins the main path.
- The main path and every Variant each have exactly one `qa`: `setup` starts from the preconditions, then each QA Step pairs what the Builder does (`do`) with what they should observe (`expect`).
- A QA Step has an `id`, used once within its `qa`. The Builder's recorded result for the step is kept under that id, so an id stays as it is when the step is reworded or moved, and a new step takes an id no step of that `qa` has had.
- A precondition is a plain sentence, or names the Flow that brings it about, with `so_that`: `flow: <flow>` for a Flow that has a file, `flow_to_write: <id>` for an entry of `flows_to_write`. Both are the id alone, without the Area.

### A Flag

A list under `flags` in the Flow's file, left out when the Flow has none. `flags.md`, beside this file, holds the fields of a Flag, what warrants one, and when one is kept, replaced or removed. Read it before you write, change or remove a Flag.

## The words

Write for the Builder: plain sentences about what happens, naming things as they appear on screen. File names, function names and other code identifiers belong in an Anchor's `at`, nowhere else.

### A Step's `does` and `sees`

The Builder reads a Step with the app open beside it, to check that what they see by hand is what the knowledge base says. Each field is quick to scan: one sentence, two short ones at most.

- `does` is the Actor's action, opening on the verb, with buttons and fields named as on screen: "Clicks Approve." Alternatives and optional actions share the sentence: "Types a name and instructions, and may add a description."
- `sees` is what confirms the Step happened: the page that opened, or what appeared, changed or became clickable. A page is named with the one or two things that identify it; labels and messages are quoted as the code has them. "The new agent page opens empty: a name field and an Instructions tab on the left, empty TOOLS, SKILLS and SUBAGENTS on the right."
- `sees` and the `expect` of the QA Step that checks it describe the same thing.
- What the Actor could do next goes in the Step where they do it; what appears only after another action goes in its own Step, Variant or QA Step; what another Flow covers stays in that Flow.
