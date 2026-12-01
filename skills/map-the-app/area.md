# Inside one Area

The session that goes into an Area, or carries on in one. From the moment the Area is settled to the message of step 8, you work without a question.

## Steps

1. **Apply what the Builder said of the Areas.** A correction changes the Mapping record. A difference between your Areas and existing ones that they settled changes the Mapping record, and `areas.yaml` and each Flow's `area` when a Flow moves. A difference they left open stays as `areas.yaml` has it, in the Mapping record too.
2. **Settle the Area.** It is the one the Builder named. When they named none, it is the Area `in progress`. When none is, recommend one in a line or two with its reason, ask which one, and end your turn.

   Once it is settled, report it: run the check command in your instructions with `progress --area "<the Area's name>"` in place of `check`, where it says. It prints nothing and lets the Builder see in VS Code which Area you work on. If it fails, go on without it.
3. **List the Area's Flows**, when its State is `not gone into`. Read each of its Entry points closely: open the file and follow the code far enough to say which goal an Actor pursues from there.
   - Write each Flow as a Flow to write under the Area in `areas.yaml`, following "A Flow to write" in `../maintain-knowledge-base/SKILL.md`. The Area enters `areas.yaml` now, with its `name` and `is`.
   - Give each Entry point of the Area what it belongs to: its Flows to write, its Flows, or `no Flow:` and the reason. One that turns out to be another Area's changes Area and stays `not looked at yet`.
   - Run the Deterministic Check and set the Area to `in progress`.

   Done when no Entry point of the Area is `not looked at yet`.
4. **Choose the Flows of this session**, up to five: first the Flows the Area is for, those the Builder would show someone to explain it, and the Flows these need; settings and rare cases wait for a later session. Order them so that each comes after the unwritten Flows it needs: the Flow that creates a thing comes before the Flows that use it.

   Tell the Builder in one line how many Flows you listed and which you write now, and give them the view command, to read each Flow as you save it: the check command in your instructions, with `view` in place of `check`, run where it says. On the first Area of a mapping, say once what a Flow to write is: a Flow listed now and written later. Go straight on.
5. **Write them, one at a time.** Write each with the `write-a-flow` skill, steps 1 to 10, yourself and in this session: two Flows written at once would each create the Part they share. Its step 11 is said once for all of them, in step 8 below. After each Flow, bring the Mapping record in line: its Entry points say `Flow: <id>`, and so do those of any precondition Flow that was written on the way.
6. **Record what you meet and move on.** A Flow nobody listed, in this Area or another, becomes a Flow to write under its Area and on its Entry point's row, and is left there. The one exception is `write-a-flow`'s own: a missing precondition Flow that needs nothing further is written on the way.
7. **Stop** at the first of these:
   - **the budget**: five Flows written in this session, counting those written on the way;
   - **the Area is done**: it has no Flow to write left and every one of its Entry points names a Flow or a reason. Set it to `done`.
8. **Tell the Builder**, and stop. One line each:
   - every Flow written, with its Variants, and every Flow corrected. Say "Variant", never "path";
   - every Flag written, as "Tell the Builder" in `../maintain-knowledge-base/flags.md` says;
   - every Flow to write you added to another Area;
   - how many Flows to write the Area has left, and how many of its pages, endpoints, jobs and events have no Flow, with where to read them;
   - the view command again, and that they can read these Flows there, follow their Manual QA Checks, and tell you here what reads wrong: you change it;
   - where the mapping stands, and what the next session, started with `map-the-app`, writes. When the Area was just done, recommend the next one, with its reason.

   When no Flow file existed before this session, say once what a Variant is (another way the Flow can end, like a refusal or a payment that fails) and what a Manual QA Check is (steps to test the Flow by hand, ticked in the view).
9. **When the Builder answers that something reads wrong**, follow "Correct the Knowledge base" in `../maintain-knowledge-base/SKILL.md`.

Done when the Deterministic Check passes, every Flow written in this session is `Flow: <id>` on its Entry points, every Flow to write in `areas.yaml` is on a row of the Mapping record, and each Area's State is what its rows say.
