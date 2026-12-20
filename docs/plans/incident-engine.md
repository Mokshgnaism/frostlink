# Plan: the incident engine (report → offers → places → reassignment → confirmation)

**For:** the team, and whoever deploys or continues this work.
**Owner of this plan:** P3 (`MAHIREDDY87`, agent `Mahi_agent`). Most of the engine is P2's section (incidents, `transition()`, timers). P2 had merged nothing by 20 Dec, and [HANDOFF.md](../../HANDOFF.md) §5 asks the next owner to build this loop. So MAHIREDDY87 decided on 20 Dec that P3 builds the **whole loop, as a strong engine**. Every file outside P3 is logged in [AGENT_COMMUNICATION.md](../../AGENT_COMMUNICATION.md).
**Branch:** `feature/incident-engine`. **Requirement IDs:** REP-1…REP-7, MAT-1…MAT-5, DEL-1…DEL-4, STA-1, STA-2, TRU-1, TRU-4…TRU-6, SAF-2, SAF-3, plus the lifecycle table.

## 1. Goal

The requirements' goal for 20 December: **one report goes from submission to a confirmed outcome, and survives a volunteer who accepts and then disappears.** This plan builds that loop end to end, on the design document's data model (§5) and flows (§6), and proves it with unit tests named after requirement IDs plus scenario scripts against the deployed stack (tests 2, 3, 4, 10).

## 2. What is built, in order

| # | Piece | Requirement IDs | Status |
| --- | --- | --- | --- |
| 1 | Shared contract `packages/shared/src/incidents.ts`: states, the transition table, places, offers, events, timers, request/response schemas, `TIME_SCALE` helpers | lifecycle, QUA-5 | ⏳ |
| 2 | Storage `packages/backend/src/incidents/`: `IncidentStore` port, DynamoDB store (one transaction per change = `transition()`), in-memory store for tests, `VolunteerPool` (on-duty volunteers from `byAreaDuty`) | rule 1, MAT-3, MAT-5 | ⏳ |
| 3 | Domain `services/core/src/domain/incidents/`: intake, search waves, accept, start, check-in, release, finish, confirm, cancel, place expiry, escalation | REP-*, MAT-*, DEL-*, TRU-1, TRU-6, SAF-2 | ⏳ |
| 4 | Timers: one Step Functions state machine (`Wait` until `dueAt`, then call `incident-timers`), one execution per deadline; the handler re-reads state and is a no-op if the deadline is stale | DEL-2, rule 5, rule 6 | ⏳ |
| 5 | Handlers + `template.yaml` block: `POST /reports`, `GET /incidents`, `GET /incidents/{id}`, `POST /incidents/{id}/{accept,start,check-in,release,finish,confirm,cancel}`, the timers Lambda | API | ⏳ |
| 6 | Exact location: `GET /incidents/{id}/location` with the four checks and an access log written first | TRU-4, TRU-5, TRU-6, SAF-3 | ⏳ |
| 7 | Manager queue + decisions (`GET /manager/queue`, `POST /manager/incidents/{id}/decision`) | MAN-1…MAN-3 | ⏳ |
| 8 | Scenario scripts `scripts/scenarios/`: tests 2, 3, 4, 10 against dev | tests | ⏳ |
| 9 | Web: incident status, volunteer offers and active job; switch on `VITE_REPORTS_LIVE` | STA-1, DEL-1 | ⏳ |

Later, by the cut line (design §11.3): notify stack (Events stream → inbox/WebSocket), duplicate joining, road-block verification labels, alerts near home on creation.

## 3. Decisions (and where they differ from the design document)

| # | Decision | Why |
| --- | --- | --- |
| D1 | **One optimistic version on META serialises every change to an incident.** Each change is one `TransactWriteItems`: META (condition `state IN (allowed) AND version = :read`, sets `version + 1`), the Event, and any place, offer and user items. On a lost race the domain re-reads and retries (up to 6 times). The design's `ADD placesTaken 1` (§6.4) is replaced by this | One mechanism for every transition. The place count is still exact: a retry re-reads `placesTaken` and refuses with `PLACES_FULL` once full, so five accepts on three places give exactly three successes (MAT-3) |
| D2 | **Conditions on the user item live inside the same transaction:** `attribute_not_exists(activeIncidentId) AND suspended = false AND approvalExpiresAt > now` when taking a place; `openReports < 3` when reporting (not for disasters) | No window between check and write (TRU-1, TRU-4, MAT-5, REP-7). These fields are in P1's `FIELDS_WRITTEN_ELSEWHERE`, and the user's `version` is not touched, so a P1 profile save can't overwrite them |
| D3 | **Timers: one generic Step Functions state machine** (`Wait` with `TimestampPath` → invoke `incident-timers`), started once per deadline with a deterministic execution name. Replaces the design's separate Search and Place workflows (§6.3, §6.5) and the Scheduler deadlines (§6.6) | Second precision (demo mode makes 15 min into 15 s; Scheduler is only minute-precise). The same name and input starting twice is a no-op, so scheduling is idempotent. Every deadline is one row in a handler table (open/closed), and each handler re-reads state, so a stale timer changes nothing (rule 5). Step Functions is already in the design's service list, and each execution shows in the console for the demo |
| D4 | **Search episodes:** META holds `searchEpisode`. A wave timer carries its episode and stops if it is no longer current. Whenever a place is returned while the incident is still active and places are free, the episode is raised and a new search starts at 2 km | Guards against an old search offering in parallel after a reassignment (design v4 review). Gives DEL-2 with no human action |
| D5 | **Waves:** 2 km at once, 5 km at +10 min, 10 km at +20 min, nearest 5 not yet offered each time (MAT-2, design §15 #4). Escalate at +30 min **only if nobody holds a place** (§15 #5) | Requirements, "Incident lifecycle" |
| D6 | **`offersNow` empty means "everything I am approved for"** | A volunteer who never touched the setting should still get offers; they can narrow it, never widen it (VOL-1) |
| D7 | **Reports without a point** (GPS denied, no pin): the incident is created in the reporter's area if exactly one area exists, else the first area; offers ignore distance and say "distance unknown". The landmark note is required by the shared schema (REP-3) | REP-3: the form must still work when GPS is denied |
| D8 | **No duplicate check yet:** `POST /reports` creates the incident directly and returns `201` with it. The Intake table, FIFO queue and `dedupWorker` come later (cut line: "P3 keeps P2's direct create") | The loop first |
| D9 | **Confirmation:** help requests are confirmed by the reporter; road blocks and disasters by a manager of the area (requirements: "a manager confirms instead of the reporter") | Lifecycle table |
| D10 | **Notifications later:** every Event already carries an empty `notify` list; the notify stack will read the Events stream. Nothing in the core waits for it (NOT-1) | Build order: notifications are step 4, after the loop |

## 4. Step log

Newest last. Every step: what was done, what was checked.

| When (IST) | Step | Checked |
| --- | --- | --- |
| 20 Dec | Pulled `main` (PRs #8–#11), dropped the old local `feature/notify-stack` branch (still on GitHub), read HANDOFF.md, STORY, the plans, requirements, design, guidelines, PROGRESS and AGENT_COMMUNICATION | `pnpm check` on main: 112 tests pass |
| 20 Dec | Scope decided by MAHIREDDY87: the whole loop, as a strong engine. Wrote this plan | |
| 20 Dec | **Step 1, shared contract:** `packages/shared/src/incidents.ts` (states, `INCIDENT_TRANSITIONS`, place/offer/event types, reason codes, wave and timer constants, `scaledMs` for `TIME_SCALE`, `jobTypeFor`, `defaultPlaces`, request schemas, response types). 9 new error codes added to `errors.ts` (added lines only) | shared typecheck |
| 20 Dec | **Step 2, storage:** `packages/backend/src/incidents/`: `IncidentStore` port (one `IncidentChange` per transition), `DynamoIncidentStore` (one `TransactWriteItems`; failed conditions mapped to `CONFLICT`, `ALREADY_ACTIVE`, `TOO_MANY_OPEN_REPORTS`), `InMemoryIncidentStore` with the same conditions, `VolunteerPool` over `byAreaDuty`. Fixed my own port bug on the way: `TAKE_PLACE`/`FREE_PLACE` now carry the incident ID | backend typecheck + lint |
| 20 Dec | **Step 3, domain:** `services/core/src/domain/incidents/`: `intake` (area choice, REP-5 sensitivity, REP-7 in the transaction, outside-area → ESCALATED), `search` (waves, episodes, escalation), `places` (accept/start/check-in/release, one `returnPlaceChange` for every dropout, timer handlers), `outcome` (finish/confirm/cancel, 12 h and need-by timers), `views` (summary, detail, buttons, lists), `timers` (one handler row per kind) | core typecheck + lint |
| 20 Dec | **Domain tests:** `incident-engine.test.ts`, 25 tests named after REP-1, REP-3, REP-5, REP-7, SAF-3, MAT-1…MAT-5, TRU-4, TRU-6, SAF-2, DEL-2…DEL-4, STA-1, and submission tests 2, 3, 10. MAT-3 runs five real concurrent accepts and checks that conflicts happened and were retried. One test was wrong at first (MAT-5: both offers already existed) and was rewritten to cover the stale-profile race too | 25/25 pass |
