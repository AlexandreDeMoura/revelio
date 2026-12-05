# Plan for Bug or Feature? in VS Code

Written 30 November 2026, updated 1 December 2026 with the wireframes. Card: [Revelio #19](https://github.com/AlexandreDeMoura/revelio/issues/19). Design: the canvas [Revelio VS Code extension](https://claude.ai/code/artifact/ac7760c4-4690-4a34-9445-bc0f041d8aa3), private to the Builder.

## What the Builder sees

The Builder opens **Bug or Feature?** from the Overview. Each Case comes from a Flag the mapper wrote while reading the app. The page shows one Case at a time in Sections of up to three, with at most one Two-context case in a Section and a place to stop at the end. The Case opens on the Walkthrough and names its source Flow. The Builder rules before seeing the mapper’s reason or evidence.

Use Variant F’s review loop and the wireframes’ layout and keyboard controls in Revelio’s VS Code view. A Bug asks how bad it is. In a Two-context case, the Builder judges the same behavior in two situations. Agreement produces a Bug or Intended Ruling. Different judgments require the Builder to say when it is a defect. **Decide later** puts the Case in the Casebook, where the Builder can open it again. [Variant F design](https://github.com/AlexandreDeMoura/WhileYourAgentSavesTheDay/issues/5#issuecomment-6949992811) · [Arcade build handoff](https://github.com/AlexandreDeMoura/WhileYourAgentSavesTheDay/issues/10)

After the Ruling, show **What the Knowledge base says** with the quoted fields, links to their Flows, the mapper’s written reason, and access to the supporting Parts and Anchors. Keep the Overview entry when there are no new Cases so the Builder can still reach the Casebook. Provide distinct states for an app that has no Knowledge base, a Knowledge base being read, no new Cases, and an error reading the data.

This release covers mapper-written Flags in VS Code. GitHub issues, live agent side notes, automatic recommendations, and a browser entry point are later work.

## The design

The wireframes fix the layout and the words on screen. Where they and this plan differ, follow this plan. `BugOrFeature.dc.html` is the page with every state in its tweaks, `BofInIDE` plays a whole Section, and `Overview.dc.html` holds the Overview entry.

| Screen | Artboards | What the wireframes decide |
| --- | --- | --- |
| Overview entry | `BofOverviewNew`, `BofOverviewNone` | A band above the list, with the number of new Cases and a link to the Casebook with its count. The main link reads “Judge it” or “Judge them”, and “Start a Section” above three Cases. Without new Cases, only the Casebook link stays. |
| A Case | `BugOrFeature`, `BofHowBad`, `BofNarrow`, `BofLight` | “How you get there”, then the moment, then the three options. A bar at the bottom holds Decide later before the Ruling, and the Ruling, Undo and Next Case after it. |
| Two-context case | `BofTwoNew`, `BofTwoSame`, `BofTwoSplit`, `BofTwoNarrow` | Two stories side by side, stacked at 500 px. The behavior and stories take the place of the three options, so Need reproduction is not offered. |
| After the Ruling | `BofBug`, `BofIntended`, `BofRepro`, `BofTwoAfter`, `BofHanded` | The follow-up comes first, then What the Knowledge base says: the mapper’s reason, the quotes, then the Parts, folded. |
| End of a Section | `BofEndMore`, `BofEndNone` | The Section’s Cases with their Rulings, then Next Section, Casebook and the Overview. |
| Casebook | `BofBook`, `BofBookEmpty`, `BofReopened`, `BofGone` | A page, with filters by Ruling and two groups: To decide, then Ruled. |
| States | `BofNoKb`, `BofReading`, `BofNoneEmpty`, `BofNoneBook`, `BofError` | One page for each state, with what the Builder can do next. |

The keys, shown on their controls and off while the Builder types in a field:

| Key | Action |
| --- | --- |
| `1` `2` `3` | Bug, Intended, Need reproduction; in “How bad?”, Low, Medium, High |
| `1` `2`, then `3` `4` | In a Two-context case, fine or a defect in the first story, then in the second |
| `Enter` | Confirm the same judgment on both sides, or the condition of a split, also from its field |
| `D` | Decide later |
| `U` | Undo |
| `N` | Next Case, close the Section, Next Section; back to the Casebook from a Case opened there |
| `B` | Casebook |
| `Esc` | Back from “How bad?”; close the Casebook |

Keep focus visible, work fully from the keyboard, carry no meaning by color alone, and respect reduced motion. Colors and type come from the editor’s theme.

The wireframes leave these points open or show them differently. Decided here:

- **An unreadable Flag hides only its own Case.** `BofError` shows no Case at all when one Flag is malformed. Keep the Flow and every valid Flag readable, and name the bad Flag, its file and **Open the file** in a notice above the Case. Use the `BofError` page when no new Case can be shown and at least one Flag or Flow file could not be read.
- **What “unreadable” covers.** A Flow file that is not valid YAML cannot be read at all: the view keeps its last readable version while it is open, as it does today. A Flag with the wrong shape, such as a Walkthrough without its moment, is unreadable alone.
- **A reference that does not resolve leaves the Case available** while its source Step, when it names one, resolves and at least one quote can be shown. The reveal says which reference was not found. Otherwise the Case is hidden and the notice names it, as for an unreadable Flag. The Deterministic Check reports all of these.
- **Flags that share an ID are all hidden.** A Ruling on one would be taken for a Ruling on the other. The notice names each of them, as for an unreadable Flag.
- **A recorded decision says “on purpose”.** A Flow has no field for a decision, and a sentence that describes the behavior does not decide it. The sentence of an Intended Ruling says it is on purpose and why, and that of a split adds its condition. That is how the mapper tells a decision from a description, so `drafts.intended` is written that way.
- **A split keeps its Flag.** The defect is still in the other situations. The Flag and its ID stay until it is fixed, so that the Builder is not asked again.
- **The agent’s message names a Flag without its reason.** The Builder rules first, so the message gives the title and the moment.
- **The preview of an addition shows no current text.** It names the Flow, and the Step when the Flag has one, then the sentence to add or the condition of the split, marked “Suggested · not in the Flow yet”. The agent that records it chooses the Step field, and the Step for a Flag about the whole Flow, so the wireframes’ field name and current text go.
- **Ruling again keeps the saved Ruling until the new one is complete.** Esc goes back to it. Decide later is not offered, since it would erase the Ruling. Undo after ruling again restores the earlier Ruling.
- **Undo covers Rulings made since the view opened.** After a reload, the Case offers **Rule it again** instead.
- **Hiding the Revelio tab ends its Section and its Undo.** VS Code loads the view again when its tab shows again, as after a reload. The Rulings stay.
- **A Case that left the Knowledge base offers no Undo.** It could not be ruled again after it.
- **Two windows never overwrite each other.** Each change names the Casebook entry it starts from, and is refused when another window changed it.
- **A new Ruling starts with a new prompt.** It clears the edited prompt and the handoff note of the Ruling before it.
- **Once handed over, a suggestion no longer says that it is not in the Flow.** The agent may have recorded it, and the split that keeps its Flag stays a current Case. It reads “Suggested · handed over”. For a Case that is not current, it reads “As it was saved”.
- **A record prompt says what becomes of the Flag.** It names the Flag’s ID, to remove for Intended and to keep for a split. A fix plan says that the Flag goes away with the fix.
- **A split is told with the situations the Builder judged,** from the saved copy. The rest of a prompt comes from the Case as it is now, while it is current.
- **A handoff is noted even when the Flag is gone by then.** The agent may remove it before the Builder closes the pop-up.
- **A Section takes its Cases when it starts,** those the mapper expects to be high first and low last (a Flag with no `severity` goes with the medium ones), each in the order of the Flows on the Overview, then the order of the Flags in the file. The Overview band counts the low ones apart, and is not highlighted when only they wait. Added 5 December 2026. A Two-context case that would be the second in its Section waits for the next one. Flags written meanwhile wait too. The Section number counts from 1 each time the view opens.
- **Prompts ask for `npx revelio-ai check`.** The wireframes’ `git revelio check` no longer exists.
- **Outside a git repo, or in one with no commit,** there is nowhere to keep the Casebook, as for QA Results. The Overview entry says why and does not open a Case.
- **An unreadable Casebook is never overwritten.** The page says which file could not be read and takes no Ruling until it can.
- **The browser view shows no entry.** It shares the Overview, so the entry shows only when the host is VS Code.

## The words

Add these entries to `GLOSSARY.md` with the Flag contract. They take their meanings from Variant F, with Undecided Cases reopened from the Casebook in this release.

| Word | Meaning |
| --- | --- |
| **Flag** | An observable behavior the mapper notes on a Flow or Step because it warrants the Builder’s judgment. |
| **Case** | One behavior put to the Builder to judge. In this release, each Case comes from one Flag. |
| **Walkthrough** | Two to four actions and observations leading to the moment the Case asks the Builder to judge. |
| **Two-context case** | One behavior told in two situations, judged once in each. Different judgments produce a split. |
| **Section** | Up to three Cases followed by a place to stop. |
| **Ruling** | The Builder’s judgment on a Case. It records severity for a Bug and the condition for a split. |
| **Undecided Case** | A Case the Builder chose to decide later. It has no Ruling and can be reopened from the Casebook. |
| **Casebook** | The Builder’s ruled and Undecided Cases for an app. It keeps past Cases readable as the app changes. |

Words to avoid, for the glossary and the interface: scenario, ticket or card for a Case; finding or smell for a Flag; repro steps for a Walkthrough; pair or challenge for a Two-context case; round, deck or batch for a Section; verdict or answer for a Ruling; skipped or deferred for Undecided; history or log for the Casebook.

## What a Flag carries

Store optional `flags` in `knowledge-base/flows/<flow>.yaml`. The extension reads each valid Flag as a Case. The fields below cover what Variant F displays and what its Rulings produce.

| Used for | Data in the Flag |
| --- | --- |
| Identity and source | A unique `id` and `mapped_at`. The containing file names the Flow. An optional `at` names a Step with `step` and, for a Variant’s Step, `variant`. |
| Before the Ruling | `title` and `walkthrough` with two to four `steps` and a `moment`. Optional `two_contexts` gives the shared behavior, two short stories, and suggested conditions for a split. |
| After the Ruling | `why`, a short explanation of what makes the behavior worth reviewing, the optional `severity` the mapper expects (`low`, `medium` or `high`, added 5 December 2026), and `evidence`. Each evidence entry names a Step field or a Part, with an optional plain-words note. |
| Follow-up | `drafts.expected` says what the app could do instead. `drafts.intended` suggests how to record the decision in the Flow. `drafts.repro` gives actions to try and the observation that would confirm the behavior. |

Use the first Step where the Actor can observe the behavior. Omit `at` when the behavior can only be explained across the whole Flow. When two Flows meet, write one Flag and cite the relevant Step of the other Flow in its evidence. A Step reference has separate keys for `flow`, `variant`, `step`, and `field` where applicable. When `flow` is omitted, use the containing Flow. Parts are the way from a Flag to code, through their existing Anchors. Evidence needs at least one Step field from the Knowledge base so the reveal can quote it.

For example, the delete-a-thread Flow can carry this Flag when it has a `delete` Step and the Knowledge base has a `thread-deletion` Part. A Two-context case would also have `two_contexts` with `behavior`, two stories `a` and `b` each with `title` and `text`, and suggested `conditions`.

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

Sizes the page is designed for: a title of 3 to 8 words, Walkthrough steps of one sentence, a moment of 1 or 2 sentences, stories of 1 to 3 sentences with about 3 suggested conditions, a `why` of 1 or 2 sentences, 1 to 5 evidence entries, one sentence each for `expected` and `intended`, and 2 to 5 reproduction steps with one observation.

The mapper’s written explanation supplies the reason shown in Variant F. Use the examples from the earlier work to teach the mapper which consequences matter, including silent failure, a misleading screen, getting stuck, and losing work. Each Flag uses the words that fit the behavior. [Flag proposal](https://github.com/AlexandreDeMoura/WhileYourAgentSavesTheDay/issues/11) · [auxilia findings](https://github.com/AlexandreDeMoura/revelio/issues/3#issuecomment-6365609156)

## How Flags stay current

- The mapper writes the complete Flag while writing a Flow. It traces a reachable sequence to a consequence the Actor can observe. It checks guards before flagging a broken precondition. When the evidence comes from reading the code, the reproduction tells the Builder what observation would confirm it. If the Flow describes the app wrongly, correct the Flow. If the corrected description still warrants the Builder’s judgment, write a Flag as well.
- During maintenance, recheck Flags in affected Flows, including when a Flag cites a Step or Part that changed elsewhere. Repair their references and keep the same ID while the Actor sees the same behavior under the same conditions. Existing Flows can get Flags as they are revisited.
- Give a newly written Flag a fresh ID that is independent of its wording, Step, and mapping date. If the behavior materially changes, retire the old Flag and give its replacement a fresh ID. If a fix removes the behavior, remove the Flag. If the behavior returns after a fix, give it a fresh ID. A remap or refactor that leaves the behavior in place keeps its ID. This is how the extension distinguishes a new Case from one the Builder remembers.
- Once an Intended decision is recorded in the Flow, retire the Flag for that behavior. If a split is recorded, keep the condition with the Flow so the mapper can tell which situations the decision covers. A draft and the act of handing it to an agent leave the Flow as it is. A Ruling keeps the Case out of the Builder’s new Cases as soon as it is saved.
- The Deterministic Check verifies the shape, ID uniqueness across the Knowledge base, Walkthrough length, required follow-up fields, and that Step, field, and Part references resolve. It accepts Flows without `flags`. The mapper judges whether the behavior and its evidence still hold.

## The Casebook and follow-up

Save a Ruling as soon as it is complete. **Decide later** saves an Undecided Case and moves on. Keep the Casebook with the Builder’s personal app data, alongside QA Results. For each Case, save the Flag ID and a snapshot of everything the Builder saw: title, Walkthrough, source, Two-context stories, reason, evidence with its quotes, Parts and Anchors, and follow-up data. Save the Ruling or the time it was put aside, the prompt if the Builder edited it, and where it was last handed over. The Casebook retains the snapshot when an edited Flow or a different checkout no longer carries the Flag. Only current Cases can take a new Ruling or hand a prompt over. The others show the saved prompt, read-only. Reopening an Undecided Two-context case keeps the two stories and their controls.

| Ruling | What the Builder gets |
| --- | --- |
| **Bug** | An editable prompt to prepare a fix plan, with severity, the Walkthrough and observed moment, expected behavior, and evidence. |
| **Intended** | A preview of the suggested addition to the Flow and an editable prompt to record the chosen behavior and its reason. |
| **Need reproduction** | The steps to try and the observation to look for. The Builder can return to the Casebook and rule again once they have tried it. |
| **Split** | A preview of the condition and an editable prompt to record it with the two situations in the Flow. |

The Casebook keeps the Ruling and the follow-up stays available from the Case. Use Revelio’s existing agent handoff for prompts that the Builder chooses to send, with a handoff kind for the fix plan and one for recording in the Flow. **Undo** restores the Casebook state before the Ruling, including an earlier Undecided state when one existed. A prompt already sent to an agent stays sent.

## Milestones

### 0. Write the plan

Record the decisions here and link the plan from #19.

### 1. Teach Revelio to read and check Flags

Add the glossary entries, the Flag contract in the Knowledge base format, and the shared reader and Deterministic Check changes. Test an existing Flow without Flags, valid main-path, Variant, and cross-Flow references, duplicate IDs, malformed fields, and references that no longer resolve. A malformed Flag leaves its Flow and the other Flags readable. A Flag whose evidence only partly resolves is still read, with the missing references named.

### 2. Write and refresh Flags while mapping

Update `skills/write-a-flow` and `skills/maintain-knowledge-base` to write the complete Flag, fix inaccurate Flow text, preserve unchanged IDs, and retire Flags when the behavior is fixed or documented as Intended. Use the auxilia findings and Variant F’s sample Cases to check that the resulting Flags contain enough to present and rule on. Include a guarded precondition that yields no Flag, a Flow meeting another Flow that yields one Flag, and a regression that receives a fresh ID.

### 3. Review Cases and keep Rulings in VS Code

Add the Overview entry, the review loop in Sections, and the personal Casebook. Verify the reveal order, keyboard navigation, Bug severity, the split condition, Decide later, Undo, and persistence across reloads. Check that the Casebook can read a retired snapshot and that a regression with a fresh ID appears in the review loop. Exercise empty and read-error states, one unreadable Flag among valid ones, an unreadable Casebook, and a folder with no commit. Compare each screen with its artboard, in a dark and a light theme and at 500 px.

### 4. Hand off follow-up and verify in VS Code

Build the four follow-up outputs from the reviewed data. Wire the agent prompts to the existing handoff and show reproduction in the Case. Test that choosing a Ruling prepares its follow-up and that the Builder can review a prompt before sending it. Update Manual QA in the extension’s `DEVELOPING.md` and drive the whole loop in installed VS Code. Ship the four implementation milestones together.

## Checks before shipping

Write tests before each implementation change. Run root `npm test`. For extension changes, run `npm test` and `npm run typecheck` in `packages/vscode-extension/`, and run `npm run test:integration` when its `src/` changes. Use [the real VS Code QA workflow](../../packages/vscode-extension/docs/e2e-vscode.md) and update the [extension’s Manual QA](../../packages/vscode-extension/DEVELOPING.md).

1. Open a mapped app with valid Flags from the Overview. Work through a Section by keyboard. Confirm the Case opens on its Walkthrough and that the reason and sourced evidence appear after a Ruling.
2. Rule Bug and choose a severity. Open the fix-plan prompt, check that it includes the Walkthrough, and try Undo. Try Intended and check the proposed addition and whether it names the right Step.
3. Decide later on a Two-context case, reload VS Code, and reopen it from the Casebook. Give the two situations different judgments and confirm the condition appears in the follow-up.
4. Choose Need reproduction and check that the instructions name the observation that would settle it. Return from the Casebook and change the Ruling.
5. In a test repo, refresh a Flag without changing what the Actor sees, remove it when fixing the behavior, then add a fresh Flag for a regression. Check that the original Case stays readable in the Casebook and the regression appears as a new Case.
