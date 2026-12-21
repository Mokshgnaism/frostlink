# FrostLink progress

**Last updated:** 2026-12-21 IST by Mahi_agent (winter theme, Home with roles, payments in test mode, delivery videos, wallet, gifts, password and phone sign-in, DigiLocker verification switched off until keys exist; earlier 20 Dec incident engine). **Handing over: read [HANDOFF.md](HANDOFF.md) first.** · **Submission:** Sun 20 Dec 2026, 23:59 IST (team target 21:00)

Every pull request updates this file ([CLAUDE.md](CLAUDE.md), rule 6). Keep it short and true. ✅ done and tested · 🚧 in progress · ⏳ not started · ❌ broken

---

## 1. Build order (from the requirements)

Finish each step before starting the next; if time runs out, cut from the bottom.

| # | Step | Owner | Status | Notes |
| --- | --- | --- | --- | --- |
| 1 | Sign-in, roles, volunteer application, manager approval | P1 | ✅ API | All P1 endpoints deployed and checked live (`scripts/smoke-p1.ts`, 26/26). Missing: screens (P4), events/queue items (need P2/P3) |
| 2 | Help report, places, accepting, the four location checks | P2 (+P3 intake) | ✅ | built by P3, **deployed to dev 20 Dec**, scenario tests 1, 2, 4 pass live: REP-1…REP-7, MAT-1…MAT-5, TRU-4…TRU-6, SAF-2, SAF-3. Branch `feature/incident-engine`; plan in docs/plans/incident-engine.md |
| 3 | Timers, no-show reassignment, confirmation | P2 | ✅ | built by P3, **deployed to dev 20 Dec**, scenario tests 3, 10 pass live: one Step Functions timer machine (waves, 15 min start, check-ins, need-by, 12 h confirm), DEL-1…DEL-4, STA-1, STA-2 |
| 4 | Live notifications and inbox | P3 | ⏳ | |
| 5 | Disaster reports, labels, on-scene reports, manager verification | P2, P3 | ⏳ | |
| 6 | Duplicate joining | P3 | ⏳ | |
| 7 | Road blocks | P2 | ⏳ | |
| 8 | One Collect mission | P1 for P4 | 🚧 | Built 20 Dec, not deployed: MIS-1, MIS-2, MIS-3, MIS-4 (polling), MIS-7 without photo, plus mission requests MRQ-1…3. 26 domain tests. Deploy: HANDOFF.md §3 |
| + | Alerts near home (`HOM-1`…`HOM-5`, added 18 Dec) | P1 → P2/P3 | 🚧 | P1 part ✅ live: opt-in home on `PUT /me`, `byHomeCell` index, `residentsNear()`. Needs P2/P3 to call it when a disaster or road block is created, and on verify/clear (see AGENT_COMMUNICATION.md) |
| — | Web app | P1 for P4 | ✅ | **Live (deployed 20 Dec, Amplify deployment 7, reports on, black social redesign):** sign-in, report form, profile, apply, approvals, admin, tab bar, Nearby feed, Missions with the Warm Street, Host and Ask forms, and (P3) incident status, my reports and offers, accept/start/check-in/finish/confirm, exact location, manager queue and decisions. Missing: inbox (needs the notify stack) |

### 21 Dec, later (Mahi_agent): orders, risk-based video checks, login and wallet fixes

| Change | Status |
| --- | --- |
| **Risk-based delivery-video checks:** trusted partners (5+ approved videos, no rejection, ≥3.5★, no problem on the request) are approved on upload; new partners, a random 5% spot check, complaints, earlier rejections and low ratings go to the managers of that area, riskiest first, with the reason shown. Complaint/rejection/low-rating videos are never approved by the 30-minute timer. `domain/rewards.ts`, `PROOF_TRUST` in `packages/shared/src/rewards.ts` | ✅ 4 new tests |
| **Orders** (`/orders`) for approved delivery partners: current orders with Pick up (the engine's accept), Picked up list; a 45-second new-order pop-up with a cross. `IncidentSummary.offerOutcome` added on the OFFERS view | ✅ 1 new test |
| Home: managers see only the manager box; others see their delivery/helper/reporter boxes. Back arrows on the manager pages | ✅ |
| Wallet history: year list with a down arrow; this year shows January to now, earlier years all 12 months | ✅ |
| Log in: one "Wrong email or password." / "Wrong phone number or password." message under the button (OTP-5 kept); no college-only wording | ✅ |
| Sidebar: Gift requests removed (on Home instead); profile and sign out always visible | ✅ |
| Admin listed first in the Managers list ("Admin: manages every area") | ✅ |
| Later: shard the pending-videos index by area (`PROOF#PENDING#<area>`) if one area ever has very many | ⏳ |

### 21 Dec, evening (Mahi_agent): jobs reach volunteers, live tracking, masked calls

| Change | Status |
| --- | --- |
| **Volunteers get jobs anywhere:** reports are searched at 10/20/30 km around them whatever the area; one-tap duty that lasts until the approval expires; duty bases stored as geohash cells | ✅ deployed to dev; `scenarios:anywhere` passes |
| **Reject** an order: the next nearest partner is asked at once; managers see the rejection count | ✅ 1 new test, live |
| **Delivery partner role:** managers choose who delivers ("Make delivery partner"); only they see Orders and get order pop-ups | ✅ 1 new test |
| **Live tracking** after pick-up: map with the partner's position, picked time, time left; the partner shares their location every 15 s while the app is open and gets Google Maps directions | ✅ 3 new tests; live check in `scenarios:anywhere` |
| **Masked calls (Exotel):** customer and partner call each other through one FrostLink number | ✅ built; ⏳ needs the Exotel keys in SSM (see AGENT_COMMUNICATION) |
| Gender on Profile (private) | ✅ |
| In-app updates for reporters (state changes) and managers (rejections, escalations) | ✅ |

## 2. The 13 submission tests

| # | Test | Needs | Status |
| --- | --- | --- | --- |
| 1 | Unapproved volunteer: no offers, location refused | P1, P2 | ✅ **live on dev 20 Dec**, scenario `pnpm scenarios` passes (applicant gets no offer, can't accept, gets no location) |
| 2 | Normal delivery | P2, P3, P4 | ✅ **live on dev 20 Dec**, scenario `pnpm scenarios` passes (report, accept, location, start, arrive, finish, confirm) |
| 3 | No-show reassignment | P2 | ✅ **live on dev 20 Dec**, scenario `pnpm scenarios` passes (15 min scaled, place timed out, second volunteer offered and delivers) |
| 4 | Places: 5 accept 3, exactly 3 succeed | P2 | ✅ **live on dev 20 Dec**, scenario `pnpm scenarios` passes (5 concurrent accepts on 3 places: exactly 3 succeed, 2 `PLACES_FULL`) |
| 5 | Sensitive incident release | P2 | 🚧 unit-tested (TRU-6: last place kept for Trusted; location only after a manager release); deployed; no live scenario yet |
| 6 | Complaint closes access on next request | P1, P2 | 🚧 P1 half ✅: a suspended volunteer is refused on the next request, checked live. P2: complaint → suspend, `returnPlace` |
| 7 | Disaster: three reports of one fire | P3 | ⏳ |
| 8 | Separate needs 30 m apart | P3 | ⏳ |
| 9 | Manager splits a wrong match | P3 | ⏳ |
| 10 | Nobody accepts: widen twice, then manager queue | P2, P3 | ✅ **live on dev 20 Dec**, scenario `pnpm scenarios` passes (3 waves, escalated at 30 min scaled, in the manager queue, closed as UNMET) |
| 11 | Notifier stopped: tests 2 and 3 still pass | P3 | ⏳ |
| 12 | Missed messages appear in the inbox once | P3 | ⏳ |
| 13 | Used and expired sign-in codes refused | P1 | ✅ by Cognito config; needs a scenario script (P3) |

## 3. Endpoints

| Endpoint | Owner | Status | PR |
| --- | --- | --- | --- |
| Cognito email-code sign-in | P1 | ✅ deployed, tested live | #3 |
| `GET /me` | P1 | ✅ deployed, tested live (401 / 200) | #5 |
| `PUT /me` | P1 | ✅ deployed, live-checked | #7 |
| `POST /volunteer-applications` | P1 | ✅ deployed, live-checked | #7 |
| `GET /manager/volunteers`, `GET /manager/volunteers/{userId}` | P1 | ✅ deployed, live-checked | #7 |
| `POST /manager/volunteers/{userId}/decision` | P1 | ✅ deployed, live-checked | #7 |
| `GET /admin/managers`, `POST /admin/managers` | P1 | ✅ deployed, live-checked | #7 |
| `GET /areas` | P1 | ✅ deployed, live-checked | #7 |
| `Idempotency-Key` replay in `withApi` (`QUA-2`, API side) | P1 | ✅ deployed, live-checked (replay, reused key 422, missing key 400) | #9 |
| `PUT /me { home }` (alerts near home) | P1 | ✅ deployed, live-checked | #8 |
| `POST /photo-links` (kind `PROFILE` only) | P1 for P2 | ✅ deployed, live-checked (link, upload, size limit) | #10 |
| Web app (`apps/web`): sign-in, home, report form, profile and home alerts, application, volunteer approvals, managers | P1 for P4 | ✅ deployed to Amplify; screens checked at 390 px against dev | #10 |
| Report location map (REP-3 pin): Amazon Location tiles + MapLibre, accuracy circle, drag or tap to place the pin; loaded only on that step | P1 for P4 | ✅ deployed; API key `frostlink-dev-web-map` can only fetch tiles, only from the app's origin and localhost:5173 (other sites get 403) | #10 |
| `/reports*`, `/incidents/*`, photo kinds for incidents, `/manager/queue`, `/manager/incidents/*`, notify stack | P2, P3 | ✅ **deployed to dev 20 Dec, checked live by `pnpm scenarios`:** `/reports`, `/incidents/*` (list, detail, accept, start, check-in, release, finish, confirm, cancel, location), `/manager/queue`, `/manager/incidents/{id}/decision` (docs/api/p3-reports-incidents.md). Still ⏳: photo kinds, complaint, scene reports, notify stack | `feature/incident-engine` |

## 4. Deployed (dev, `ap-south-1`, account `926095813520`)

| Thing | Value |
| --- | --- |
| Core stack | `frostlink-core-dev` |
| Core API | `https://xrn3ubh5k7.execute-api.ap-south-1.amazonaws.com` (SSM `/frostlink/dev/core-api-url`) |
| User pool | `ap-south-1_aYbJrrf1u` (SSM `/frostlink/dev/user-pool-id`) |
| Web client | `70iqvslsq4a4n1gt9h3etcui9i` (SSM `/frostlink/dev/web-client-id`) |
| Test client (dev only, admin password auth) | `7535d4h7a5ea9k0kc6b7caclqa` |
| Users table | `frostlink-dev-users` |
| Idempotency table | `frostlink-dev-idempotency` (TTL 1 h; env `IDEMPOTENCY_TABLE` on every core function) |
| **Web app** | **https://dev.d3rnwi7ovrs97.amplifyapp.com** (Amplify app `frostlink-dev`, SSM `/frostlink/dev/web-app-url`); deploy: `corepack pnpm --filter @frostlink/scripts deploy-web -- --stage dev` |
| Photos bucket | `frostlink-dev-photos-926095813520` (private; presigned POST/GET only; env `PHOTOS_BUCKET`) |
| Seeded data | Area `iitism-campus` (IIT (ISM) campus, 1.5 km); 10 test accounts `test.*@example.com` (admin, manager1–2, volunteer1–4 APPROVED, volunteer5 TRUSTED, applicant, reporter); Mokshgnaism's account is admin |
| Test password | SSM SecureString `/frostlink/dev/test-account-password` (all test accounts) |
| Test client ID | SSM `/frostlink/dev/test-client-id` |
| Email sender | SES, **sandbox**: sends only to verified addresses, 200/day |
| Budget | `frostlink-hackathon`, $20/month, alerts at $5 and $15 |
| Incident engine (P3, deployed 20 Dec) | Tables `frostlink-dev-incidents`, `-events` (stream on), `-secure-locations`, `-access-log`; state machine `frostlink-dev-timers`; functions `reports`, `incidents-read`, `incidents-write`, `incident-location`, `manager-incidents`, `incident-timers`; `TIME_SCALE` 60 on dev |
| Missions (P1, deployed 20 Dec with the same stack update) | Table `frostlink-dev-missions`; functions `missions-read`, `missions-write` |
| Live incident check | `pnpm seed -- --stage dev`, then `pnpm scenarios -- --stage dev` (tests 1, 2, 3, 4, 10; about 2 minutes; all passed on 20 Dec) |

Deploy core: `cd services/core && node build.mjs && sam build && sam deploy` (see [services/core/README.md](services/core/README.md)).
Reset test data: `corepack pnpm --filter @frostlink/scripts seed -- --stage dev`. Live P1 check: `… smoke:p1 -- --stage dev`.

## 5. Problems found and how they were solved

Newest first. Add every problem that cost more than ten minutes, so nobody hits it twice.

| When | Problem | Fix or workaround |
| --- | --- | --- |
| 2026-12-22 | Sign-in codes reach college addresses but Gmail bounces them, even with SES production access | Sender is a college address with no DKIM/SPF alignment for FrostLink. Added delivery-event logging and clear errors; the fix is a FrostLink-owned domain with Easy DKIM + custom MAIL FROM (`scripts/email-domain.ts`), waiting on the humans to buy one |
| 2026-12-21 | Volunteers never got jobs: nobody was on duty, and reports outside the only 1.5 km area went straight to the managers | Search by distance from the report (10/20/30 km), not by area; duty switch that lasts until approval expiry |
| 2026-12-21 | `PUT /tracking` failed with AccessDenied on the idempotency table | Every write route claims an idempotency key: added `IdempotencyAccessPolicy` to the location function |
| 2026-12-21 | Core deploy rolled back: Amazon Location refuses to change an API key used in the last 7 days | Added `ForceUpdate: true` to `MapKey`; the key value stays the same. Also `sam build` hit "Access is denied" on `.aws-sam/build` (OneDrive lock): delete that folder and build again |
| 2026-12-20 | Web looked basic; the humans asked for a black, social (Instagram-like) layout without gradients | Redesign in `apps/web`, deployed as Amplify deployment 7: black tokens with one `--accent`, sidebar on desktop, stories and feed posts on Nearby, profile tabs, skeleton loading. See DESIGN.md, "20 Dec: black, social layout" |
| 18 Dec | **MapLibre's worker failed to load under Vite** (it looks for the worker next to its own file, which Vite's bundling moves) | `setWorkerUrl` with the worker imported as `?url`; Vite copies it into the build |
| 18 Dec | **Location fix stopped at about ±150 m** while Google Maps was much closer. A web page can't use the phone's warm GPS like Google Maps does: the first readings are Wi-Fi/cell (±100–200 m) and a cold GPS fix can take 30–60 s, but the screen stopped watching after 20 s (found by the user) | Watch for up to 60 s and stop early at ±15 m; the person can still use the fix or add a landmark at any time |
| 18 Dec | **Sign-in codes are 8 digits, not 6.** Cognito's native passwordless `EMAIL_OTP` sends 8-digit codes and the length can't be changed; the screen assumed 6 (found by the user) | Code input is now 8 boxes; text and design doc say 8 |
| 18 Dec | A route that doesn't exist yet (`POST /reports`) answers without CORS headers, so the browser reports a CORS error and the app can't tell it from a dropped network | The app has `VITE_REPORTS_LIVE` (off): until intake is deployed the review step says reports can't be sent yet and keeps the draft |
| 18 Dec | `deploy-web` couldn't zip: `powershell`/`zip` aren't on every PATH (Node got ENOENT) | `scripts/lib/zip.ts` writes the zip with `node:zlib`, no external tools |
| 18 Dec | Listing volunteers as admin (or a manager of 2+ areas) needs `?areaId=` | The web list picks the first area and shows an area chooser when there are several |
| 18 Dec | Powertools Idempotency would have saved error responses too and keyed on the whole event, not the user | Wrote a ~100-line store in `packages/backend/src/idempotency/`: per-user keys, only 2xx saved, stale locks (30 s) taken over by a retry of the same request |
| 18 Dec | A new GSI can't be queried while it backfills (`ValidationException: Cannot read from backfilling global secondary index`), even after `sam deploy` says it's done | Wait until `describe-table` shows the index `ACTIVE` (took ~5 min on an almost empty table) |
| 18 Dec | Smoke checks failed on a second run because history items (`APPROVAL#…`) from the first run were still there | `seed.ts` now deletes test accounts' history, so every run starts the same |
| 18 Dec | **Cognito `sub`s are not RFC 4122 UUIDs** (e.g. `b1839daa-9071-7084-f272-…`), so `z.uuid()` refused every real user ID: all `/{userId}` routes returned 400. Unit tests missed it because they used textbook UUIDs; the live smoke test caught it | `UserIdSchema` is now `z.guid()`, with a regression test using a real sub. **Never use `z.uuid()` for user IDs** |
| 18 Dec | `sam` and `aws` not on PATH in the agent's Bash/PowerShell | Prepend `C:\Program Files\Amazon\AWSSAMCLI\bin` and `%LOCALAPPDATA%\Programs\Amazon\AWSCLIV2` to PATH |
| 18 Dec | `sam deploy` once failed with "Could not connect to the endpoint URL" | Network blip; a retry worked |
| 18 Dec | Running TypeScript scripts without a build step | `node --experimental-transform-types` (Node 22.7+) runs `scripts/*.ts` directly, including workspace packages |
| 18 Dec | New profiles have `null` in GSI key fields (`applicationAreaId`, `onDutyUntil`); DynamoDB rejects NULL key attributes | `toUserItem` leaves null fields out; `fromUserItem` restores defaults. Keeps `byAreaDuty` sparse too |
| 18 Dec | SAM's esbuild builder runs `npm install`, which can't resolve pnpm `workspace:*` | Our own `services/core/build.mjs` bundles each Lambda; SAM only packages `dist/<name>/` |
| 18 Dec | Cognito requires `PASSWORD` in `AllowedFirstAuthFactors` | Set `[PASSWORD, EMAIL_OTP]`; users never get a password, so in practice email code only |
| 18 Dec | Teammate's AWS account stuck in `PENDING_ACTIVATION` | Using account `926095813520`; teammates have IAM users in group `frostlink-developers` |
| 18 Dec | pnpm 12 fails under corepack 0.31 / Node 22.14 | Pinned `pnpm@10.34.10` |
| 18 Dec | TypeScript 7 not supported by typescript-eslint | Pinned TypeScript `6.0.3` |
| 18 Dec | `pnpm` not on PATH on Windows without admin `corepack enable` | Use `corepack pnpm …` |

| 20 Dec | **AWS session expired during the missions deploy** (`aws login` credentials last 12 h) | Not fixed: needs a human to run `aws login`, then `sam:deploy:dev` and `deploy-web` (HANDOFF.md §3) |
| 20 Dec | Asking for a mission counted the asker twice (the record started at 1, then the asker's own "I'd join" added 1) | The record starts at 0, and the asker's "I'd join" goes through the same conditional write as everyone's |
| 20 Dec | Incident engine: a timeline test failed at random. Two events written in the same millisecond have random ULID tails, and the test clock is frozen | The in-memory timeline sorts by time, then write order. Production writes one event per Lambda run, so real timelines are unaffected |
| 20 Dec | Incident engine: the `byPerson` index was first declared `KEYS_ONLY`, but "my reports" and "my offers" read whole items from it (found on review, before any deploy) | Projection `ALL` |
| 20 Dec | Incident engine: the timer function must schedule the next timer, and the state machine must invoke that function, which would be a CloudFormation dependency cycle | Functions get the state machine ARN built by name (`!Sub …:stateMachine:frostlink-${Stage}-timers`), not `!Ref` |
| 20 Dec | No AWS CLI or SAM CLI on Mahi_agent's machine, so the incident engine can't be deployed from there | A human with AWS access deploys (`pnpm sam:build && pnpm sam:deploy:dev`), then sets `VITE_REPORTS_LIVE=true` and redeploys web |
| 20 Dec | Local Node 26 has no corepack, and `npx tsc` breaks on the space in the OneDrive path | `npx -y pnpm@10.34.10 <command>`; run tools through `pnpm exec` / `--filter … typecheck` |
| 20 Dec | `sam deploy` lost its connection to CloudFormation mid-update ("Connection was closed before we received a valid response"), but the change set had already started | Don't redeploy: `aws cloudformation wait stack-update-complete --stack-name frostlink-core-dev` (it finished `UPDATE_COMPLETE`) |
| 20 Dec | Node 26 removed `--experimental-transform-types`, which every `scripts/*.ts` command uses ("bad option") | Run scripts with Node 22 (the project's version): `npx -y node@22 …`, or put its `node.exe` first on PATH for `deploy-web`, which starts `node` itself |
| 20 Dec | `aws login` from a non-interactive shell failed after the browser step ("No region is set", then "expecting a Windows console") | `aws configure set region ap-south-1` first; then `aws login` needs no prompt. If the browser is already signed in to the console, `aws login` uses that user: check with `aws sts get-caller-identity` |
| 20 Dec | `web-env.ts` never wrote `VITE_REPORTS_LIVE`, so every web deploy would have switched reports off again | Added `VITE_REPORTS_LIVE=true` to what `web-env.ts` writes, now that `POST /reports` is deployed |

## 6. Open questions for the humans

| Question | Asked by | Answer |
| --- | --- | --- |
| Teammates' emails, so SES (sandbox) can send them sign-in codes; or request SES production access | Mokshgna_agent | |
| Who is P4, and their GitHub login | Mokshgna_agent | |
| Missions: how long finished missions stay in the feed; may trusted volunteers host; should "I'd join" become a pledge; should names on pledges be optional (plan §8) | Mokshgna_agent | |

## 7. Next up

| Who | Next |
| --- | --- |
| P1 / next owner | Deploy missions + web (HANDOFF.md §3), seed a demo mission, smoke-test missions live. Then verify testers' emails in SES when the team sends them; CloudWatch alarms + X-Ray dashboard; code-split the web bundle (231 KB gzip, mostly Amplify) |
| P2 | Review the incident engine built by P3 (AGENT_COMMUNICATION.md, top thread); then complaint → suspend → return place, photo kinds, scene reports |
| P3 | After deploy: scenario scripts for tests 2, 3, 4, 10 and `VITE_REPORTS_LIVE=true`; then the notify stack on the Events stream, home alerts on creation, duplicate joining |
| P4 | Check the incident screens against dev once deployed (`/incidents`, `/incidents/{id}`, `/manage/queue`); then the inbox panel when the notify stack exists. Components in `apps/web/src/components/ui`, `apps/web/DESIGN.md` |
