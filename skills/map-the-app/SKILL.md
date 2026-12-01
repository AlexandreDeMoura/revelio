---
name: map-the-app
description: Fill the knowledge base in `knowledge-base/` from zero, one Area at a time, over several sessions. Use when the Builder asks to map the app, or to carry on a mapping that `knowledge-base/mapping-record.md` records.
---

# Map the app

Mapping fills the knowledge base of an app nobody has described yet. You make an inventory of the app's Entry points and come back with Areas; the Builder picks one; you list its Flows and write the first five, one at a time, with the `write-a-flow` skill. The rest takes more sessions, each started by the Builder. What carries the mapping from one session to the next is the Mapping record.

An **Entry point** is a place where something outside the system starts something inside it: a page, an endpoint, a scheduled job, an incoming event. Every Flow starts at one; one Entry point may serve several Flows, and some serve none.

## One question

Which Area to start with is the one question of a session, and none is asked when the Builder already named the Area or one is in progress. Everything after it is yours to decide: the list of Flows, which are written first, how a goal splits into Flows. The Builder judges it in the web view or in VS Code, where they read the Flows and follow them by hand, then asks for changes; a decision put to them in the chat is one they take before they can see it.

## Say it short

Everything you say to the Builder is short, recommendations above all.

- A message holds what the Builder has to decide now, and what was done. A doubt of yours that changes nothing they decide now goes in the Mapping record.
- A recommendation is one or two lines: the choice, then the reason.
- An Area, a Flow, a Flow to write or a Flag is one line.
- Whatever is longer lives in the Mapping record or the knowledge base, and your message says where.

The Builder decides on what they read in full. A recommendation too long to read gets skimmed and accepted, and then nobody has decided anything.

## Words the Builder reads

The Builder is new to this vocabulary. A term is explained once, in plain words, where it first appears in what you say: the explanation below opens with knowledge base, Flow, Area and Mapping record, and the steps of `area.md` say where Flow to write, Variant and Manual QA Check are explained. Flag is explained in "Tell the Builder" of `../maintain-knowledge-base/flags.md`. Some terms are never said to the Builder:

- **Entry point**: say "pages, endpoints, scheduled jobs and incoming events", or whichever of them you mean.
- **Actor**: name the Actor ("a Member"), or say "the people using the app".
- **Deterministic Check**: say "the knowledge base check".
- **Builder**: say "you".

Part, Anchor, Entity, QA Step and QA Result are left to the guide (`docs/words.md` in Revelio's repo); use them only when the Builder does.

## Steps

1. **Look whether `knowledge-base/mapping-record.md` exists**, and read it when it does. Nothing else is read yet.
2. **Give the Builder your opening message**, as text in your reply, before any further tool call. The Builder never sees what you think, so an opening you only thought was not given. Which message it is depends on the record:

   | The Mapping record | Opening message | The session |
   |---|---|---|
   | does not exist | The explanation below. | `inventory.md` |
   | has a row "not looked at yet", a row naming a Flow to write, or `areas.yaml` lists a Flow to write | One line on where the mapping stands ("3 of 9 Areas done, Agents in progress with 4 Flows to write left"). | `area.md` |
   | has neither, and `areas.yaml` lists no Flow to write | One line: every Entry point is accounted for. | `end.md` |

   When the Builder names a Flow to write, the session writes that Flow, whatever the record says: the opening message is one line naming it. Write it with the `write-a-flow` skill; when the Mapping record exists, bring it in line as step 5 of `area.md` says. Then tell the Builder as step 8 of `area.md` says, and stop.

   When the Builder says that something written reads wrong, follow "Correct the Knowledge base" in `../maintain-knowledge-base/SKILL.md` instead: the opening message is one line naming what you correct.

   Done when the message is written out in your reply.
3. **Read the session's file and follow it.**

**The explanation** opens a mapping. The Builder is about to wait while you read their whole app, and is likely new to Revelio, so they are told what is coming and what the words mean. It is the one message that breaks "Say it short", on purpose. Say this, in your own words where the app calls for it (an example Flow or Area from this app is better than the ones below):

> Mapping your app with Revelio. The result is a **knowledge base**: files in `knowledge-base/` that describe your app in plain words, so you can understand it without reading the code.
> It's made of **Flows**: each is one thing someone does in your app, from what starts it to what they see at the end, like "Start a thread". Flows are grouped into **Areas**, the regions of your app you'd name in conversation, like Chat or Billing.
> First I read the code for every page, endpoint, scheduled job and incoming event, and come back with the Areas I see. You pick one, and I write up to five of its Flows without stopping. You read them in the web view or in VS Code, then tell me what to change.
> The rest comes over later sessions. I keep track in a **Mapping record** (`knowledge-base/mapping-record.md`), a working file that's deleted when the mapping is done.

When the Builder already named the Area, say that you start with it instead of "You pick one".

## The Mapping record

`knowledge-base/mapping-record.md` is the working document of the mapping: it describes the mapping, where every other file of `knowledge-base/` describes the app. It is the only state of the mapping besides the knowledge base itself, so every session leaves it true before it ends. It is deleted once the app is mapped.

```markdown
# Mapping record

Inventory taken at commit `4f1c2ab9…` (full id): 22 pages, 129 endpoints, 3 scheduled jobs, 2 incoming events.

## Areas

| Area | Is | Flows, roughly | Such as | State |
|---|---|---|---|---|
| Chat | Talking to an agent in a thread. | 8 | Start a thread; Approve a tool call | in progress |
| Agents | Setting up an agent and its tools. | 6 | Create an agent; Add a server to an agent | not gone into |

## Entry points

An Entry point is a page, an endpoint, a scheduled job or an incoming event: a place where someone or something outside the app starts something in it.

| Kind | Entry point | In | Area | Belongs to |
|---|---|---|---|---|
| page | /agents/[id]/chat | web/src/app/agents/[id]/chat/page.tsx | Chat | Flow: start-a-thread |
| endpoint | POST /threads/{id}/runs | backend/app/runs/router.py | Chat | Flow: start-a-thread, Flow to write: stop-a-run |
| job | Trigger scheduler, every minute | backend/app/triggers/scheduler.py | Triggers | not looked at yet |
| endpoint | GET /health | backend/app/main.py | | no Flow: the host's uptime probe, no Actor observes it |
```

- An Area's **State** is `not gone into`, `in progress` (its Flows are listed) or `done`.
- **Entry point** names it as someone outside the system meets it: the address of a page, the method and path of an endpoint, the name and rhythm of a job, the event and where it comes from. **In** is the file that declares it. This is the one file of `knowledge-base/` where a code path is written outside an Anchor.
- **Belongs to** is one of four things: `Flow: <id>` for a Flow that has a file, `Flow to write: <id>` for an entry of `flows_to_write`, `not looked at yet`, or `no Flow: <reason>`. An Entry point that serves several Flows lists each.
- An Area is a row here, and only here, until its first Flow or Flow to write: only then does it enter `areas.yaml`. Until then, renaming it, changing what it covers or dropping it changes this file and nothing else.

Bring the record back in line with the knowledge base whenever you read it: a row that says `Flow to write: <id>` for a Flow that now has a file becomes `Flow: <id>`, and an Area's State follows its rows. A record from an earlier version of this skill may have a `Pilot:` line, which you remove, and an Area that is `list to correct`, which becomes `in progress`.
