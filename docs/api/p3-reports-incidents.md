# Reports, incidents, exact locations and the manager queue

Owner of this page: **P3** (`MAHIREDDY87`, agent `Mahi_agent`). The incident routes are P2's section; P3 built them for the 20 Dec loop (see [docs/plans/incident-engine.md](../plans/incident-engine.md)) and P2 reviews.

Conventions (auth, idempotency, errors, times, IDs) are in [README.md](README.md) and are not repeated here. Every schema named below is exported from `@frostlink/shared`; the web app validates with the same schema before sending (rule 8).

**Status:** built and tested (150 unit tests), **not deployed yet**. Until it is, keep `VITE_REPORTS_LIVE=false`.

---

## 1. Routes

| Method and path | Who | Body / query | Returns |
| --- | --- | --- | --- |
| `POST /reports` | any signed-in user | `CreateReportRequestSchema` | `201` `ReportReceipt` `{ reportId, incident: IncidentSummary }`, header `location: /incidents/<id>` |
| `GET /incidents` | any signed-in user | `ListIncidentsQuerySchema`: `view=MINE` (my reports, default), `OFFERS` (offers sent to me), `AREA` (managers: their areas); optional `state`, `type`, `category`, `limit` | `{ items: IncidentSummary[], nextCursor: null }` (newest 100, no cursor at pilot scale) |
| `GET /incidents/{incidentId}` | reporter, anyone offered or holding a place, managers of the area | `IncidentParamsSchema` | `IncidentDetail`. Anyone else gets `404` (not `403`, so IDs can't be probed) |
| `POST /incidents/{id}/accept` | approved volunteer who was offered it | `AcceptRequestSchema` `{ safetyConfirmed? }` (required `true` for road blocks and disasters, SAF-2) | `IncidentDetail` |
| `POST /incidents/{id}/start` | holder of a place | `StartRequestSchema` `{ etaMinutes }` (1–240) | `IncidentDetail` |
| `POST /incidents/{id}/check-in` | holder who has started | `CheckInRequestSchema`: `{ etaMinutes }` (still coming) or `{ arrived: true }` | `IncidentDetail` |
| `POST /incidents/{id}/release` | holder (even if their approval lapsed) | none | `IncidentDetail`; the place goes back and the search restarts (MAT-4) |
| `POST /incidents/{id}/finish` | the lead | `FinishRequestSchema`: `{ kind: 'DELIVERY', quantityDelivered }` for help, `{ kind: 'HAZARD', hazardState: 'CLEARED' \| 'STILL_THERE' \| 'WORSE' }` for hazards | `IncidentDetail` (state `AWAITING_CONFIRMATION`) |
| `POST /incidents/{id}/confirm` | the reporter (help) or a manager of the area (road block, disaster) | `ConfirmRequestSchema` `{ received: boolean }` | `IncidentDetail`. `false` → `ESCALATED` (DEL-4) |
| `POST /incidents/{id}/cancel` | the reporter, before it is finished | `CancelRequestSchema` `{ reason? }` (body may be empty) | `IncidentDetail` |
| `GET /incidents/{id}/location` | see §3 | none | `ExactLocation`, header `cache-control: no-store` |
| `GET /manager/queue` | manager or admin | none | `ManagerQueue` `{ items: ManagerQueueItem[] }`, already sorted (§4) |
| `POST /manager/incidents/{id}/decision` | manager of the incident's area, or admin | `ManagerDecisionRequestSchema` (§4) | `IncidentDetail` |

Every `POST` needs an `Idempotency-Key` (README §3). A replay returns the first response.

## 2. What the screen should show

- **Buttons:** draw them from `IncidentDetail.actions` only (`ACCEPT`, `START`, `CHECK_IN`, `RELEASE`, `FINISH`, `CONFIRM`, `CANCEL`, `VIEW_LOCATION`). The server computes them from the stored state and the caller; the screen never recomputes the rules.
- **Status:** `state` plus the `timeline` (`type`, `reason`, `from`, `to`, `at`, `actorRole`). Timeline entries never name a person or include a manager's note (STA-1). Use `reason` for the wording, e.g. `NOT_STARTED_IN_TIME` → "The first volunteer didn't start in time; we found someone else."
- **Places:** `places[]` shows first name and approving group only (TRU-7), with `isLead` and `isMe`.
- **Offers:** `GET /incidents?view=OFFERS` gives `roughDistanceM` (rounded to 500 m, from the volunteer's duty base to the snapped incident position) or `null` if the report had no point.
- **Location:** `roundedLocation` (0.005° grid, about 500 m) is fine for a map pin on any screen. The exact point comes only from §3, and only when `actions` includes `VIEW_LOCATION`.
- **Unconfirmed:** `unconfirmed: true` on a `RESOLVED` incident means the 12-hour confirmation window passed without an answer.

## 3. `GET /incidents/{id}/location`: the four checks (design §6.7)

Each check reads fresh data; the first failure answers `403 LOCATION_CLOSED` with `details.check` set to the check's name (the name is safe to show; it carries no data).

| # | Check | Fails with |
| --- | --- | --- |
| 1 | Account: not suspended, approval not expired | `ACCOUNT_SUSPENDED`, or `LOCATION_CLOSED` + `ACCOUNT` |
| 2 | The caller holds an `ASSIGNED` or `IN_PROGRESS` place | `PLACE` |
| 3 | The incident is `ASSIGNED` or `IN_PROGRESS` | `INCIDENT` |
| 4 | If sensitive: two places held, one by a Trusted volunteer, **and** a manager released it | `SENSITIVE_RELEASE` |

Managers of the area (and the admin) skip checks 1–4. Every successful read first writes the access log (viewer, role, reason, time; never the point). If that write fails, the request fails (TRU-5).

## 4. Manager queue and decisions

**Queue order (MAN-1):** `COMPLAINT` 1, `DISASTER` 2, `SENSITIVE_RELEASE` 3, `WORSE_THAN_REPORTED` 4, `ESCALATED` 5, `VOLUNTEER_APPLICATION` 6; ties oldest first (`since`). Each item has `incident` (a summary) or `volunteer` (`{ userId, displayName }`, decided at `/manager/volunteers`). Complaints and "worse than reported" have no producer yet, so they don't appear today.

**Decisions (MAN-2):** every decision needs a `reason` of 3–500 characters (MAN-3); it is stored on the event, not shown to the public.

| `action` | Allowed when | Effect |
| --- | --- | --- |
| `REOPEN` | `ESCALATED` | Back to `OPEN`, `ASSIGNED` or `IN_PROGRESS` from the places held; a new search starts if places are free |
| `CLOSE` | `ESCALATED` | `UNMET`; holders and the reporter's open-report slot are freed |
| `SET_PLACES` + `places` (1–10) | not final | Never below the number held (`VALIDATION_FAILED`); a full incident that gains a place starts a new search |
| `RELEASE_LOCATION` | sensitive, `ASSIGNED`/`IN_PROGRESS`, two held, one Trusted | Check 4 of §3 passes from now on |

## 5. Errors added for these routes

`NOT_OFFERED` 403, `NOT_YOUR_PLACE` 403, `NOT_LEAD` 403, `NOT_REPORTER` 403, `LOCATION_CLOSED` 403, `PLACES_FULL` 409, `ALREADY_ACTIVE` 409 (MAT-5), `LAST_PLACE_FOR_TRUSTED` 409 (TRU-6), `TOO_MANY_OPEN_REPORTS` 429 (REP-7). Also used: `NOT_FOUND`, `INVALID_STATE` (`details.current`), `CONFLICT` (retry), `NOT_AREA_MANAGER`, `FORBIDDEN`, `VALIDATION_FAILED`. Each code needs an `errors.<CODE>` key in `locales/en.json` (rule 7).

## 6. Timers (for whoever demos it)

All durations are requirement minutes divided by `TIME_SCALE` (dev 60: one minute becomes one second; prod 1). Waves at 0 / 10 / 20 min (2 / 5 / 10 km, nearest 5 each); escalation at 30 min if nobody holds a place; 15 min to start; a check-in at the ETA with 10 min to answer; escalation at `needBy` if still unfilled; 12 h to confirm. Each timer is one `frostlink-<stage>-timers` Step Functions execution named after its task (e.g. `wave-<id>-e1-w2`), visible in the console.
