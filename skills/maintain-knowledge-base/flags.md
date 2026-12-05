# Flags

A Flag notes an observable behavior of the app that warrants the Builder's judgment: is it a bug, or is it meant? The Builder judges each Flag as a **Case**. Their judgment is a **Ruling**, kept under the Flag's `id` on their own computer, where you cannot read it.

Flags stand beside a description that is true. When a Flow says something the code does not do, correct the Flow first; write a Flag when the corrected behavior still warrants judgment.

## What warrants a Flag

A behavior warrants a Flag when all four hold:

1. **An Actor reaches it.** You traced a sequence, from a state the app can be in, to what the Actor observes. Before a Flag on a precondition that breaks, find the code that would let it break and look for a **guard**: a disabled control, a refusal in the backend, another screen that prevents the state. A guarded case has no Flag; the guard belongs in the Flow it protects. When one way is guarded, another way you can trace still counts.
2. **It costs the Actor something**, such as:
   - **silence**: they act, it fails, and the screen shows nothing;
   - **a misleading screen**: it says or implies something that is not so, such as a label, an order, a number or a message the app does not hold;
   - **getting stuck**: nothing on screen leads on or back;
   - **losing work**: something they wrote, made or were shown goes, with no warning or no way back;
   - **not being told**: something that concerns them happens out of their sight.
3. **The Builder could change the app over it.** Told only what happens, they could say "bug" or "that is meant". A matter of taste, a limit the screen states and the Actor can live with, and a feature the app lacks have no Flag.
4. **It is still to be decided.** A Flow that says the behavior is **on purpose** holds the Builder's decision, for the situations it names (see "Record a decision"). A sentence that only describes the behavior decides nothing. What the Builder asked for in the task at hand is decided too, and a defect of your own change is fixed, not flagged.

Code that deliberately does something, such as erasing at once, can warrant a Flag as much as code that forgot a case.

**A behavior the Actor meets only during an outage**, when a service, the network or a connection fails, warrants a Flag only when it costs **lost work**, or **a misleading screen about something that lasts**: data shown as saved that is not, a publication shown as private that is public. A wrong, vague or generic message during the outage has no Flag: it goes away when the service comes back, and every app has some. The same behavior met in ordinary use is judged by the four points above.

**One behavior, one Flag.** Read the Flags of every Flow the behavior touches before you write one.

- Where two Flows meet (the Actor goes from one into the other and something breaks), there is one Flag, on the Flow where the Actor first observes it. It cites the Step of the other Flow in its `evidence`.
- One cause that shows in two Flows that do not meet gives two Flags, one on each.

## The fields

```yaml
flags:
  - id: 8eef62d6-c009-4af6-9a46-90167fb118e9
    at: { step: delete }
    title: A thread disappears at once
    mapped_at: 2026-11-30
    walkthrough:
      steps:
        - Open a test thread where the agent made a file.
        - Open the thread menu and choose Delete.
      moment: The thread and its file disappear without confirmation or undo.
    why: A click on Delete can lose the work the agent did in the thread.
    severity: high
    evidence:
      - { step: delete, field: sees }
      - { part: thread-deletion }
    drafts:
      expected: Ask for confirmation before removing the thread and its files.
      intended: Delete removes the thread at once, on purpose, so disposable threads are quick to clear.
      repro:
        steps:
          - Have an agent create a file in a disposable thread.
          - Save the link to the file.
          - Delete the thread from its menu.
          - Open the saved file link again.
        observe: The thread disappears without confirmation or undo, and the saved file link no longer opens.
```

Every field is required but `at`. The Builder rules from `title`, `walkthrough` and `two_contexts` alone, and reads the rest afterwards. So those three say what happens, in words that leave the judgment open, and `why` holds the reason. Everything is in the words of the screen, as "The words" in `SKILL.md` says.

- `id` is a fresh UUID for every Flag you write. Generate it: `node -e 'console.log(crypto.randomUUID())'`.
- `at` names the Step where the Actor first observes the behavior: `step`, and `variant` for a Step in a Variant's own list. Without `variant` the Step is one of the main path. Leave `at` out when the behavior can only be explained across the whole Flow. The Step is always in the Flow whose file holds the Flag.
- `title` is 3 to 8 words. `mapped_at` is the day the Flag was written, as `2026-11-30`.
- `walkthrough` is the context the Case opens on: two to four `steps`, one sentence each, as someone using the app goes through them, then the `moment` to judge, in one or two sentences. Someone who has never opened the Flow can picture it.
- `why` says in one or two sentences what makes the behavior worth reviewing: what it costs the Actor.
- `severity` is how bad you expect the Builder to find it if they rule it a bug: `low`, `medium` or `high`. New Cases come to the Builder high first and low last, and the Overview counts the low ones apart, so be honest: most Flags are not high.
  - `high`: an Actor loses work or data, someone sees what they must not, or money or trust is at stake, in ordinary use.
  - `medium`: an Actor in ordinary use gets stuck, is misled, or is not told, and can recover.
  - `low`: it needs a rare sequence or an outage, or costs the Actor little: a moment of confusion, an action to do again.
- `evidence` has one to five entries. Each cites a Step field (`step`, `field` as `does`, `sees` or `system`, with `variant` and `flow` as needed) or a `part`, and may add a `note` in plain words. Without `flow` the Step is one of this Flow. At least one entry cites a Step field, and the field it cites is filled in. Code is reached through a Part's Anchors, so cite the Part whose Anchors point at the code that causes the behavior, adding an Anchor when none does.
- `drafts.expected` says in one sentence what the app could do instead.
- `drafts.intended` is the sentence that would record the behavior in the Flow as the Builder's decision. It says "on purpose" and gives a reason the Builder could hold.
- `drafts.repro` has two to five `steps` for someone who knows the app only from its screen, and what to `observe`: the one thing that, seen, shows the behavior is real. What you read in the code and nobody has seen on screen is confirmed or refuted there.

A behavior that is right in one ordinary situation and wrong in another is a **Two-context case**. It has one more field, with the behavior, a short story of each situation, and about three conditions that could tell them apart. Each completes “It’s a defect when …”, in lower case and without a full stop:

```yaml
    two_contexts:
      behavior: Delete removes the thread without asking.
      a:
        title: A throwaway thread
        text: The Member tries a prompt, reads the answer and deletes the thread.
      b:
        title: A thread with a file
        text: The agent spent an hour on a file, and the Member chooses Delete by mistake.
      conditions:
        - the thread holds a file
        - the thread is more than a day old
        - someone else can open the thread
```

## Keep the Flags current

The Builder has judged a Flag by its `id`. The same behavior under a new id would be asked again, and a new behavior under an old id would be taken as judged.

Recheck, after a change to the code or to a Flow:

- every Flag in the Flows you changed;
- every Flag elsewhere that cites one of those Flows, or a Part whose capability or Anchors you changed. Search `knowledge-base/flows/` for `flow: <id>` and `part: <id>`.

Trace each one's sequence through the code again, guards included, and take its case:

| The Actor now | The Flag |
|---|---|
| meets the same behavior under the same conditions | keeps its `id` and `mapped_at`. Repair `at`, `evidence` and any sentence that is no longer true, and give it a `severity` when it has none. Renamed Steps, moved code, a refactor and a Flow written again all end here. |
| meets a materially different behavior, or the same one under different conditions | is removed. When the new behavior warrants a Flag, it gets one of its own, with a fresh `id`. |
| does not meet it any more: it was fixed, guarded or removed | is removed. |
| meets it, and the Flow now says it is on purpose in every situation | is removed. |
| meets it, and the Flow says it is on purpose in some situations only | keeps its `id`: the Builder judged the other situations a defect. |

A Ruling alone changes nothing here, nor does a draft or a prompt handed to an agent: the code and the Flow decide.

A behavior that comes **back** after a fix is a regression, and gets a fresh `id`, even when its words are the same: never reuse an `id` found in git history. When a revert brings the old Flag back with the behavior, replace its `id`.

Then look for new Flags in the Flows you re-read, the ones that have none yet included. Done when every Flag above has taken a case, and every Step you re-read has been held against "What warrants a Flag".

## Record a decision

The Builder says a behavior is meant, or asks you to record it.

- **Meant in every situation**: add one sentence to the field of the Step where the Actor meets it, that says it is **on purpose** and why: "Delete removes the thread at once, on purpose, so disposable threads are quick to clear." Then remove its Flag.
- **Meant in some situations only**: the sentence carries the condition: "Delete removes the thread at once, on purpose unless the thread holds a file, so disposable threads are quick to clear." Keep the Flag: the defect is still there.

The Step still says what the code does, in both. "On purpose" is written for a decision of the Builder and nothing else, so that whoever reads the Flow next can tell it from a description.

## Tell the Builder

One line per Flag you wrote: its Flow, its title, its `severity`, and its `walkthrough.moment`. Leave its reason in the file, since the Builder rules before they read it. One line per Flag you removed, with what removed it: fixed, replaced or recorded as meant. A Flag you only repaired goes unsaid.

Say once, the first time in the knowledge base that Flags are written, what one is: something the app does that they may want to judge, as a bug or as meant.
