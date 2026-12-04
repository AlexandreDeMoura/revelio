# Dispatch implementation plan

Written 3 December 2026. Card: [Revelio #30](https://github.com/AlexandreDeMoura/revelio/issues/30).

## Purpose and scope

Dispatch is a working B2B app for a small commercial maintenance company. Office staff receive service requests, quote the work, schedule technicians, reserve materials, record visits, and collect payment. Customers manage several premises and approve work through a portal.

Dispatch replaces `revelio-test-pantry` as Revelio's main example. It must be useful to demonstrate and test Revelio because its behavior is real: records survive restarts, several people can act on the same job, and actions in one Area affect what is possible in another.

Build **eight Areas and 42 Flows**: 40 operational Flows plus signing in and out. Every Flow below has a trigger and an observable outcome. Variants belong to their Flow and do not increase the count. Searching, filtering, opening menus, and dashboard counters do not inflate it either.

The first release runs locally with seeded fictional data. It supports two maintenance companies to exercise isolation, several customers per company, and desktop office screens, a mobile-friendly technician view, and a customer portal. All eight Areas are required for completion.

## Repository and delivery

- Proposed app checkout: `../revelio-test-dispatch`, separate from Revelio and Pantry. This planning task only adds this plan to Revelio; creating and building that checkout is implementation work.
- Keep this plan in Revelio while the replacement is coordinated here. Put Dispatch's setup instructions, business vocabulary, implementation notes, tests, and Knowledge base in its own repo. Link its repo from this plan once created.
- Preserve Pantry until Dispatch meets the acceptance criteria and its replacement demo assets are ready. Replacing the example does not require renaming unrelated test fixture paths in Revelio.
- Do not install packages or commit on the Builder's behalf. Before adding packages, present their purpose, exact versions, and the commands for the Builder to run. Commit code and its Knowledge base together when suggesting commits.
- Track the replacement as one card on project 7. Its checklist uses the milestone names below. Default priority is P2 unless the Builder chooses another priority; the plan makes the card Ready, not In progress.

## Actors and access

| Actor | Responsibilities and access |
| --- | --- |
| Administrator | Manages staff access, skills, working hours, and all company operations. |
| Dispatcher | Manages customers, sites, service requests, quotes, work orders, and scheduling. Reads stock availability and invoice status. |
| Technician | Reads assigned visits and the site information needed for them; records work and consumes reserved materials. Cannot browse other technicians' jobs or company billing. |
| Stockkeeper | Maintains the material catalog and stock movements; reserves and releases materials for visits. Reads the work summary needed to prepare materials. |
| Billing clerk | Reads completed work and customer billing details; drafts and issues invoices and records payments. Cannot read site access instructions. |
| Customer contact | Reads and acts on records belonging to their customer account: premises, requests, published quotes, visit windows, reports, and issued invoices. Cannot read internal notes or other customers' records. |
| Scheduled clock | Starts quote expiry, appointment reminders, and overdue invoice reminders. |

A person may hold more than one staff role; customer contacts use separate customer access. Check company, customer, role, assignment, and record state on the server for every read and change. Hiding a button is insufficient. Reassignment removes the old technician's access on their next request, even with an old URL or an already open screen. Prevent deactivation or demotion of the last active Administrator.

## Areas and Flows

The IDs are planning references. Keep each Flow name unique across the app. Each table lists a minimum business Variant to implement and verify; add relevant permission, stale-record, validation, and failure Variants when writing its actual Steps.

### Customers and sites

Customer accounts, the premises serviced, equipment at those premises, and access information.

| ID | Flow | Actor and trigger | Observable outcome | Required Variant |
| --- | --- | --- | --- | --- |
| C1 | Register a customer | Dispatcher submits customer and billing details. | A customer account is available for requests and sites. | A duplicate customer reference is refused. |
| C2 | Add a service site | Dispatcher adds an address and site contact to a customer. | The site is available when requesting work. | An archived customer cannot receive a new site. |
| C3 | Register equipment at a site | Dispatcher records a unit's type, serial number, and service notes. | The equipment appears at that site and can be named on a request. | A serial number already registered within that company is refused. |
| C4 | Update site access instructions | Customer contact saves opening hours, arrival instructions, and an access code. | Authorized staff see the latest instructions and their update time. | A contact from another customer is refused without revealing the instructions. |
| C5 | Archive a service site | Dispatcher asks to archive a site. | The site leaves choices for new work; its past records remain readable. | Open work orders block archival and are listed. |

### Requests and work orders

Incoming problems and the work the company agrees to organize in response.

| ID | Flow | Actor and trigger | Observable outcome | Required Variant |
| --- | --- | --- | --- | --- |
| R1 | Submit a service request | Customer contact submits a problem for a site, optionally naming equipment. | A numbered request appears in the customer portal and office inbox. | Equipment from another site is refused. |
| R2 | Triage a service request | Dispatcher sets urgency, required skills, and a work summary. | The request is marked triaged with its assessment. | Another dispatcher has changed the request; saving is refused until refreshed. |
| R3 | Open a work order | Dispatcher converts a triaged request. | One work order links to the request, customer, site, and optional equipment. | Repeating the conversion returns the existing work order. |
| R4 | Close a request without work | Dispatcher records why a new or triaged request will not proceed. | The request is closed and the customer can read the reason. | A converted request directs the Dispatcher to its work order. |
| R5 | Cancel a work order | Dispatcher confirms cancellation and its reason before work has started. | Future visits are cancelled, reservations released, and the customer sees cancellation. | Work already started or invoiced blocks cancellation and explains why. |

### Quotes and approvals

The proposed scope and price, customer decisions, and expiry.

| ID | Flow | Actor and trigger | Observable outcome | Required Variant |
| --- | --- | --- | --- | --- |
| Q1 | Prepare a quote | Dispatcher saves scope, labor, materials, and an expiry time on an open work order. | A draft with a calculated total is available for review. | After a previous quote is declined or expired, a new revision preserves the old quote. |
| Q2 | Publish a quote | Dispatcher confirms a complete draft. | The customer sees an immutable published revision and a notification. | Another pending or accepted quote blocks publication. |
| Q3 | Approve a quote | Customer contact accepts the current published quote before expiry. | The accepted scope and total are recorded; the work order becomes eligible for scheduling. | An expired or superseded quote is refused, including from an old browser tab. |
| Q4 | Decline a quote | Customer contact submits a reason on a pending quote. | The quote is declined and the Dispatcher sees the reason. | A quote already accepted cannot be declined. |
| Q5 | Expire unanswered quotes | Scheduled clock reaches a pending quote's expiry. | The quote becomes expired and cannot be accepted. | Concurrent acceptance and expiry produce exactly one final decision. |

### Scheduling

Visit appointments, technician assignment, and appointment notifications.

| ID | Flow | Actor and trigger | Observable outcome | Required Variant |
| --- | --- | --- | --- | --- |
| S1 | Schedule a service visit | Dispatcher chooses an eligible work order, qualified technician, and time window. | A visit appears on the schedule, technician agenda, and customer portal. | Overlapping work, missing skills, or time outside working hours blocks the booking. |
| S2 | Reschedule a visit | Dispatcher changes the window on a visit that has not started. | All three views show the new time and the customer has a change notification. | The new window conflicts; the original booking remains intact. |
| S3 | Reassign a visit | Dispatcher assigns another qualified technician before the visit starts. | The new technician gains access and the previous technician loses it. | The new technician is unavailable; assignment and access remain unchanged. |
| S4 | Cancel a service visit | Dispatcher cancels an unstarted visit with a reason. | The slot and its material reservations are released; the work order remains open for rebooking. | A started visit cannot be cancelled. |
| S5 | Send appointment reminders | Scheduled clock enters a visit's reminder window. | One notification identifies the current appointment to its customer contact. | A cancelled or rescheduled appointment does not receive an obsolete reminder. |

### Fieldwork

The technician's working day and the evidence of what happened on site.

| ID | Flow | Actor and trigger | Observable outcome | Required Variant |
| --- | --- | --- | --- | --- |
| F1 | Open an assigned visit | Technician selects a visit from their agenda or follows its URL. | The current assignment, scope, equipment, and permitted access instructions are shown. | A reassigned or cancelled visit refuses access or shows the cancellation without access instructions. |
| F2 | Start a service visit | Assigned Technician confirms arrival. | The visit is in progress with an arrival time. | A cancelled visit or inactive technician cannot start work. |
| F3 | Record work performed | Assigned Technician saves notes, labor duration, and checklist answers during a visit. | The report draft persists and is visible to office staff. | A stale save is refused without losing the text on screen. |
| F4 | Record an incomplete visit | Assigned Technician records a reason and the remaining work. | The visit ends as incomplete; the work order requires a follow-up visit. | Missing remaining-work details prevent submission. |
| F5 | Complete a work order | Assigned Technician confirms a complete report on the current visit. | The visit and work order are completed; the customer sees the report and billing can begin. | Missing checklist answers or unresolved material reservations block completion. |

### Materials and stock

The catalog, deliveries, and materials committed to or used on visits.

| ID | Flow | Actor and trigger | Observable outcome | Required Variant |
| --- | --- | --- | --- | --- |
| M1 | Add a material to the catalog | Stockkeeper saves a material code, description, unit, and unit price. | The material can be quoted and received into stock. | A duplicate code within the company is refused. |
| M2 | Receive a material delivery | Stockkeeper records material, quantity, and a delivery reference. | On-hand stock increases and a movement records who received it. | Repeating the same delivery reference and line does not increase stock twice. |
| M3 | Reserve materials for a visit | Stockkeeper reserves quantities for a scheduled visit. | Available stock decreases while on-hand stock stays the same. | Two simultaneous reservations cannot claim the same last units. |
| M4 | Record material consumption | Assigned Technician records reserved quantities actually used during an active visit. | The reservation and on-hand stock decrease together, with a recorded movement. | Consumption above the reservation is refused. |
| M5 | Release unused materials | Stockkeeper releases unused quantities reserved for a visit. | The units become available again and the release appears in the record of movements. | Already consumed quantities cannot be released. |

### Billing and payments

Invoices based on approved work, payment records, and overdue reminders.

| ID | Flow | Actor and trigger | Observable outcome | Required Variant |
| --- | --- | --- | --- | --- |
| B1 | Draft an invoice | Billing clerk creates an invoice for a completed work order. | A draft copies the accepted quote's line items and total and names the completed report. | An incomplete job or an existing non-void invoice blocks a second draft. |
| B2 | Issue an invoice | Billing clerk confirms billing details and a due date. | An immutable numbered invoice is visible in the customer portal and can be printed. | A double submission issues one invoice with one number. |
| B3 | Record a customer payment | Billing clerk enters an amount, date, and payment reference. | The payment appears and the remaining balance updates, including partial payment. | A duplicate reference or payment above the balance is refused. |
| B4 | Void an unpaid invoice | Billing clerk records a reason on an issued invoice with no payments. | The invoice is visibly void and reminders stop; its number and contents remain in history. | An invoice with any payment cannot be voided. |
| B5 | Remind a customer about an overdue invoice | Scheduled clock reaches an issued invoice's configured reminder time. | One reminder shows the current unpaid balance to the customer contact. | A paid or void invoice is skipped, including when payment races with the reminder. |

### Team and access

Staff accounts, role changes, qualifications, and session access.

| ID | Flow | Actor and trigger | Observable outcome | Required Variant |
| --- | --- | --- | --- | --- |
| T1 | Sign in to Dispatch | Staff member or Customer contact submits their credentials. | A session opens the workspace allowed by their account. | Incorrect credentials or a deactivated account leave the person signed out. |
| T2 | Sign out of Dispatch | Signed-in person chooses Sign out. | The session ends and protected requests require signing in again. | Reusing the old session cannot read protected records. |
| T3 | Invite a staff member | Administrator submits an email and initial roles. | A pending invitation is visible and a local notification carries a time-limited invitation link. | An active company member cannot be invited again. |
| T4 | Accept a staff invitation | Invited person opens a valid link and sets their credentials. | The invitation is consumed and the person can enter that company with its assigned roles. | Expired or already used invitations cannot create another membership. |
| T5 | Change a staff member's role | Administrator saves a new set of roles. | Subsequent requests use the new permissions, including existing sessions. | Removing the last active Administrator's administrator role is refused. |
| T6 | Set technician skills and working hours | Administrator saves qualifications and a weekly work pattern. | Scheduling uses those qualifications and hours. | Changes that invalidate future assigned visits are blocked and list those visits. |
| T7 | Deactivate a staff member | Administrator confirms deactivation. | Existing sessions stop working and the person is unavailable for new assignments. | Future or active assignments must be resolved first; the last active Administrator is protected. |

**Count: 5 + 5 + 5 + 5 + 5 + 5 + 5 + 7 = 42 Flows across eight Areas.**

## Business rules that connect the Areas

1. **Customer boundaries follow the record.** A request's site and equipment must belong to its customer and company. Archived sites cannot receive new requests or work orders. Quotes, work orders, visits, reports, reservations, and invoices retain that association. An identifier in a URL never grants access.
2. **Approval precedes scheduling.** A work order needs an accepted quote before its first visit. Accepted scope and prices remain fixed through follow-up visits. Changing that scope after acceptance is outside the first release; the office must create a separate request and quote.
3. **Quotes are versioned records.** Drafts are editable. Published revisions cannot be edited; pending quotes can only be accepted, declined, or expired. A new draft is allowed after decline or expiry, and accepting any quote prevents another accepted quote on that work order. Expiry is enforced at acceptance time even if the scheduled task has not run.
4. **Visits are exclusive reservations of a person's time.** Use half-open intervals so adjacent visits are allowed. Validate overlaps, current qualifications, working hours, and active membership in the same transaction that books or changes the visit. The first release schedules one technician per visit and one live visit per work order.
5. **Cancellation has one recorded result.** Cancelling an unstarted work order cancels its future visits and releases their unused reservations together. Cancelling one visit leaves the work order eligible for rebooking. No partial cancellation is shown as success.
6. **Access follows current assignment.** A technician receives site access instructions for their current visits only. Removing an assignment prevents subsequent reads of those instructions and report changes; already displayed information cannot be recalled. Access codes never enter notifications or audit event payloads.
7. **Stock never goes negative.** Available equals on-hand minus active reservations. Reserving does not consume stock; consumption reduces both reservation and on-hand quantities. Ending any visit requires consuming or releasing its remaining reservations.
8. **An incomplete visit is not a completed job.** Preserve its report and reason. A new visit belongs to the same work order and accepted quote. Billing is unavailable until a later visit completes that work order. Completed reports are read-only in the first release.
9. **Billing follows the agreed price.** Invoice the accepted fixed-price quote after completion; recorded labor and material use are operational evidence and do not silently change the bill. One non-void invoice per work order. Store money in integer minor units, use EUR, positive integer material quantities, and tax-free fictional example prices. Issued invoices retain their billing details and lines if customer details later change. This is a demo billing system; legal invoice localization is outside this release.
10. **Retries cannot duplicate business actions.** Conversion, publication, acceptance, deliveries, consumption, invoice issuance, payments, and scheduled notifications use stable operation identifiers or equivalent unique constraints. Conflicting writes return a readable outcome and leave stored records consistent.
11. **Time is explicit.** Store timestamps in UTC and display schedules in the company's timezone. Seed the main company with Europe/Paris. Define working hours in that timezone, reject ambiguous or nonexistent local appointment times, and test a daylight-saving boundary. A controllable clock makes expiry and reminders reproducible.
12. **Notifications describe committed state.** Save the business change and an outgoing notification record atomically. Before delivering, recheck whether a quote, appointment, or invoice is still current. Deliver into an in-app notification inbox and a local delivery outbox; no external email or payment service is needed. A second run does not duplicate a reminder for the same record revision and reminder window.

## Records and state changes

Use a persistent relational database with transactions and migrations. Seed data and tests use the same schema as the running app.

| Record | Relationships and important state |
| --- | --- |
| Company | Owns business records, a timezone, and company-specific reference numbers. |
| Account, staff membership, customer access, invitation, session | Accounts authenticate; memberships grant company roles; customer access grants access to one customer account. Invitations expire and are single-use; sessions can be invalidated. |
| Customer, site, equipment | A customer belongs to a company; a site belongs to a customer; equipment belongs to one site. Archived sites remain in history. |
| Service request | Belongs to a customer and site; optionally names equipment. States: new, triaged, converted, closed. |
| Work order | Belongs to one converted request. States: open, in progress, follow-up required, completed, cancelled. Acceptance and scheduled visits are related records rather than duplicated work-order states. |
| Quote and quote line | Each revision belongs to a work order. States: draft, pending, accepted, declined, expired. Accepted lines are the pricing source for billing. |
| Visit and work report | Visits belong to a work order and technician. States: scheduled, in progress, incomplete, completed, cancelled. Each visit has one report, editable while active and fixed when ended. |
| Material, stock movement, reservation | Materials belong to a company. Movements record receipts and consumption; reservations bind quantities to visits. Releases preserve their history. |
| Invoice, invoice line, payment | An invoice belongs to a work order. States: draft, issued, void; partial payment, paid, and overdue are derived from balance and due time. Payments belong to an issued invoice. |
| Notification and audit event | Notifications record intended and delivered messages. Audit events record who changed what and when, with safe business details. Neither includes credentials or site access codes. |

When mapping Dispatch, persistent records become Entities only where Steps create or change them. Other Parts are named for capabilities the Builder can explain, such as Quote acceptance, Visit scheduling, Stock reservation, Technician access, and Invoice issuance. Reuse a Part where the same capability serves several Flows. Parts do not depend on other Parts and are not a mirror of the folder tree.

## Implementation shape

Use TypeScript throughout, a React browser app, a Node API, and SQLite for local persistence. Use Vite for the browser build, Express for HTTP routing, Vitest for automated behavior checks, and Playwright for browser checks, subject to the Builder approving package additions and exact versions before implementation. Prefer a small SQL layer and explicit migrations over adding an ORM. Choose and pin the SQLite driver against the selected Node runtime before writing persistence code.

These are proposed implementation choices, not instructions to install packages now. Keep the final approved dependency list and install commands in Dispatch's README, with an exact runtime version and lockfile. No new dependency is required to add this plan.

```text
revelio-test-dispatch/
  README.md
  AGENTS.md
  GLOSSARY.md
  package.json
  package-lock.json
  web/src/
    app/                  # Session, navigation, and role-specific workspaces
    customers/
    requests/
    quotes/
    scheduling/
    fieldwork/
    materials/
    billing/
    team/
  backend/src/
    server.ts
    auth/
    customers/
    requests/
    quotes/
    scheduling/
    fieldwork/
    materials/
    billing/
    team/
    jobs/                 # Expiry and reminders
    db/                   # Migrations, transactions, and seed data
  tests/e2e/
  scripts/
  docs/
  knowledge-base/         # Written from implemented code
```

Keep route handling, business decisions, and persistence distinct enough to test permissions, state changes, and transactions without a browser. Enforce rules in the API, including when invoked directly. Use real persisted sessions and password hashing; a development account chooser may fill credentials, but must go through the normal sign-in path. Production account recovery, customer self-registration, and SSO are outside this release; seed customer accounts and use invitations for staff.

The office has a left navigation for the eight Areas, searchable record lists, and detail pages with related records and an audit timeline. Technicians start on a touch-friendly Today page. Customers start on their sites and requests and can follow a request through quote, visit, report, and invoice. Give empty, loading, saving, conflict, and failure states clear text and recovery actions. Use visible keyboard focus, labeled inputs, and status text alongside color.

Search and initial list views are Steps in the relevant goal-based Flows. During mapping, record every additional real goal discovered in the app as another Flow; 42 is the minimum inventory, not a reason to omit authentication errors or additional independently useful behavior.

## Repeatable demo data

Seed a fictional maintenance company, **Northstar Maintenance**, serving shops, offices, and small warehouses. Provide a second company, **Harbor Services**, with deliberately similar references to prove that company isolation uses identity rather than names. All addresses, access codes, account credentials, and business documents are fictional.

Provide named accounts for every human Actor, a second Technician for reassignment, and two customer accounts in the main company. Seed at least six sites, ten equipment records, eight materials, and twelve work orders spread across the lifecycle. Include an unanswered quote near expiry, overlapping technician slots, a last-unit stock reservation, an incomplete visit, a completed job awaiting billing, a partially paid invoice, and an overdue invoice.

Expose these documented commands after the dependencies are approved and installed by the Builder:

- `npm run dev`: start the API and browser app with the approved local configuration.
- `npm run db:seed`: populate a new local database; refuse to overwrite existing data.
- `npm run demo:reset`: explicitly replace only the configured local demo database and demo notification data; refuse any non-demo target.
- `npm run demo:clock -- <ISO timestamp>`: set a persisted demo clock shared by the API and scheduled runner; unavailable outside demo mode. Seed dates relative to this clock.
- `npm run jobs:run`: run due jobs against that same clock and report processed, delivered, and skipped records. The development app also runs a periodic scheduler using the same job handlers.
- `npm test`, `npm run typecheck`, `npm run build`, and `npm run test:e2e`: run the documented checks without implicit dependency installation or browser downloads.

Use stable seed references and test IDs, but show readable names in the interface. A reset must recreate the same Manual QA Check setup, including accounts and credentials documented for local demo use. Avoid dependencies on live services, today's wall clock, geocoding, or secrets.

## Verification and Revelio coverage

Write a failing behavioral test before each implementation change. Use API and database tests for business rules, permissions, isolation, conflicting changes, and retry behavior. Use browser tests for important paths across Areas, role-specific screens, and observable failure recovery. Do not duplicate every internal function with a matching test.

Required checks include:

- Every Flow's main path and required business Variant; a traceability table links its ID to automated coverage and its Manual QA Check.
- Wrong-company and wrong-customer reads and writes for each record family, plus technician reads and report changes after reassignment.
- Two clients competing for one slot, one stock unit, one quote decision, or the same payment balance. Assert the stored result as well as the HTTP response.
- Restarting the app preserves records; a fresh database migrates and seeds; resetting only the demo database restores the documented starting point.
- Quote acceptance at the expiry boundary, Paris daylight-saving scheduling, appointment rescheduling before reminder delivery, payment before overdue delivery, and repeat execution of every scheduled job.
- One complete request-to-payment path, plus an incomplete visit followed by a successful second visit, through the real browser and API.

Map the app from its implemented Entry points using the installed Revelio skills. This inventory guides implementation; it must not be copied into a Knowledge base as if it already describes code. A Flow to write names behavior the app already has, never a promised capability.

At completion, the Knowledge base has all eight Areas and at least these 42 written Flows, the named Actors, reusable Parts, real screen and backend Anchors, and Entities with plain-word relationships. Every Step where the system does something names Parts. Each main path and every Variant has exactly one Manual QA Check with repeatable setup. Run the Deterministic Check and inspect the Knowledge base in both Revelio views.

Demonstrate Bug or Feature? with behavior implemented intentionally and described accurately. Suitable decisions to flag for the Builder include blocking cancellation after work starts, refusing overpayment, or allowing adjacent visits without travel time. Record actual observed behavior and evidence; do not introduce a privacy or data-integrity defect to manufacture a Case.

## Milestones

Each milestone is reviewable on its own. Write its tests first, implement its behavior, run relevant checks, and update its Knowledge base alongside the code once Revelio is installed. Tick the matching card milestone only after that work passes its checks. Staging and committing remain with the Builder.

### 1. Establish the runnable app and persistent foundation

- Create the separate app checkout, its business glossary and agent instructions, and the approved package manifests and lockfile after the Builder runs the installation commands.
- Add the browser shell, API, database migrations, test harness, session authentication, company isolation, injected clock, and safe audit events.
- Deliver T1 and T2 using seeded accounts for both companies. Document the first-run commands. Install Revelio only through commands run by the Builder and pin the chosen released version.
- Acceptance: sign in, restart, sign out, and verify isolation through API requests; the normal build, typecheck, and tests run locally.

### 2. Implement team access and technician availability

- Deliver T3–T7, the team screens, single-use invitations, skills, and working hours. Start the local notification inbox and outbox used for invitations.
- Acceptance: use an invitation, change a role during an existing session, deactivate a member, and prove that the last Administrator is protected.

### 3. Implement customers and service intake

- Deliver C1–C5 and R1–R5, with customer and site detail pages and a customer portal.
- Acceptance: a customer submits a request, the office triages and converts it once, and archived or incorrectly associated records are refused. Cancellation of an empty work order works now; extend its tests when visits and stock are added.

### 4. Implement quotes and customer decisions

- Deliver Q1–Q5, immutable revisions, totals, customer approval screens, notification records, and the first scheduled job runner.
- Acceptance: publish, accept, decline, and expire quotes; a second browser cannot accept an obsolete quote; simultaneous acceptance and expiry leave one decision.

### 5. Implement visit scheduling and assignment access

- Deliver S1–S5, the office schedule, technician agenda, reminder delivery, and assignment-based read access. Integrate work-order cancellation with future visits.
- Acceptance: unapproved work cannot be scheduled; qualified and available technicians can be booked; overlap is refused; reassignment changes access immediately; reminders use the latest appointment.

### 6. Implement material stock and visit reservations

- Deliver M1–M5, stock and movement screens, and transaction-safe receipt, reservation, consumption, and release operations. Complete cancellation's stock effects.
- Consumption's active-visit preconditions are verified through API tests with seeded active visits here; its technician screen is finished with Fieldwork in milestone 7.
- Acceptance: two clients cannot reserve the same final unit; cancellation releases reservations; repeated receipt and consumption requests do not change stock twice.

### 7. Implement technician fieldwork and follow-up visits

- Deliver F1–F5 and the technician mobile layout, including the consumption screen, persisted report drafts, checklists, and immutable finished reports.
- Acceptance: finish a normal job and an incomplete-then-follow-up job; unresolved materials block completion; a reassigned technician cannot read access instructions or alter a report.

### 8. Implement billing and complete scheduled notifications

- Deliver B1–B5, invoice history and printing, partial payments, voiding, overdue reminders, and customer billing views.
- Acceptance: only completed work can be invoiced, prices come from the accepted quote, double issuance and duplicate payments are harmless, and payment or voiding prevents obsolete reminders.

### 9. Complete the demo data and verify the Knowledge base

- Finish deterministic seed/reset commands, the shared controllable clock, lifecycle examples, and the traceability table for all 42 Flows.
- Map all implemented Entry points, fill remaining Flows to write, verify Anchors and Entity relationships, and run every Manual QA Check from reset data. Add evidence-backed Flags for actual product decisions worth reviewing.
- Acceptance: all app checks and the Deterministic Check pass; all eight Areas and 42 or more written Flows can be read in Revelio; the complete request-to-payment browser path passes after a clean reset.

### 10. Replace the Pantry demonstration with Dispatch

- Update Revelio's main README, extension README, screenshots, and recordings to use Dispatch and show its real behavior. Inspect `scripts/demo.mjs` and `scripts/readme-videos/` to replace their Pantry-specific stories where they serve the main demo. Review and retain unrelated historical docs and test fixture names.
- The existing demo script synthesizes commits. Replace that mechanism with preparing a fresh Dispatch data/Knowledge base demo and giving the Builder commit commands for a real history demonstration; the implementation agent must not create commits. Keep personal QA Results and the Casebook out of app commits.
- Use one coherent demonstration: approve a quote, reserve materials, assign a visit, then show a scheduling or permission change reflected in its Flow and code. Use a separate implemented product decision for Bug or Feature?.
- Acceptance: screenshots, words, code Anchors, and recorded observations match the app; the old Pantry example is no longer the main public demonstration. Open Dispatch in real VS Code and inspect the Overview, a Flow, a Part's code, a Manual QA Check, Changes where Builder-created history exists, and a Case.
- Run Revelio's `npm test` for demo-script changes. Run extension tests, typecheck, integration checks, update its Manual QA section, and follow its real VS Code instructions if extension behavior changes. For documentation and asset changes alone, record why those extension checks are skipped.

## Final acceptance

- [ ] Dispatch starts from the documented setup and persists changes across restarts.
- [ ] Eight Areas and at least 42 implemented Flows are usable through the appropriate workspace.
- [ ] Company, customer, role, assignment, and state restrictions are enforced by the API and verified.
- [ ] The quote-to-visit-to-stock-to-report-to-invoice relationships follow the rules above under conflicting requests and retries.
- [ ] The main path and at least one business Variant of every Flow work; the Knowledge base documents every implemented Variant with a Manual QA Check.
- [ ] Reset data, the shared clock, and the local notification outbox make manual demonstrations repeatable without outside services.
- [ ] App tests, typecheck, build, browser checks, and the Deterministic Check pass.
- [ ] The Builder can read all eight Areas, follow real Anchors, run Manual QA Checks, and judge evidence-backed Cases in installed Revelio.
- [ ] Dispatch replaces Pantry in the main example documentation and recordings, with no staging or commits performed by the agent.

## Deferred work

Keep the first release focused on this service lifecycle. Defer route optimization and travel-time estimates, maps, live email/SMS, online card payments, accounting integrations, recurring service contracts, multiple technicians on one visit, multiple warehouses, purchase orders, offline synchronization, file/photo uploads, SSO, customer account onboarding, changes to accepted scope, credit notes, and country-specific invoice compliance. These can be later efforts; none is needed to make the 42 Flows above real.
