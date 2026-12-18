# FrostLink progress

**Last updated:** 2026-12-18 13:00 IST by Mokshgna_agent · **Submission:** Sun 20 Dec 2026, 23:59 IST (team target 21:00)

Every pull request updates this file ([CLAUDE.md](CLAUDE.md), rule 6). Keep it short and true. ✅ done and tested · 🚧 in progress · ⏳ not started · ❌ broken

---

## 1. Build order (from the requirements)

Finish each step before starting the next; if time runs out, cut from the bottom.

| # | Step | Owner | Status | Notes |
| --- | --- | --- | --- | --- |
| 1 | Sign-in, roles, volunteer application, manager approval | P1 | 🚧 | Sign-in and `GET /me` deployed; approval endpoints in progress |
| 2 | Help report, places, accepting, the four location checks | P2 (+P3 intake) | ⏳ | |
| 3 | Timers, no-show reassignment, confirmation | P2 | ⏳ | |
| 4 | Live notifications and inbox | P3 | ⏳ | |
| 5 | Disaster reports, labels, on-scene reports, manager verification | P2, P3 | ⏳ | |
| 6 | Duplicate joining | P3 | ⏳ | |
| 7 | Road blocks | P2 | ⏳ | |
| 8 | One Collect mission | P4 | ⏳ | Only after all 13 tests pass |
| — | Web app (7 screens + inbox panel) | P4 | ⏳ | P4 not named yet |

## 2. The 13 submission tests

| # | Test | Needs | Status |
| --- | --- | --- | --- |
| 1 | Unapproved volunteer: no offers, location refused | P1, P2 | ⏳ (P1 half: `withApi` already refuses non-approved users) |
| 2 | Normal delivery | P2, P3, P4 | ⏳ |
| 3 | No-show reassignment | P2 | ⏳ |
| 4 | Places: 5 accept 3, exactly 3 succeed | P2 | ⏳ |
| 5 | Sensitive incident release | P2 | ⏳ |
| 6 | Complaint closes access on next request | P1, P2 | ⏳ (P1 half done: fresh DB read on every request) |
| 7 | Disaster: three reports of one fire | P3 | ⏳ |
| 8 | Separate needs 30 m apart | P3 | ⏳ |
| 9 | Manager splits a wrong match | P3 | ⏳ |
| 10 | Nobody accepts: widen twice, then manager queue | P2, P3 | ⏳ |
| 11 | Notifier stopped: tests 2 and 3 still pass | P3 | ⏳ |
| 12 | Missed messages appear in the inbox once | P3 | ⏳ |
| 13 | Used and expired sign-in codes refused | P1 | ✅ by Cognito config; needs a scenario script (P3) |

## 3. Endpoints

| Endpoint | Owner | Status | PR |
| --- | --- | --- | --- |
| Cognito email-code sign-in | P1 | ✅ deployed, tested live | #3 |
| `GET /me` | P1 | ✅ deployed, tested live (401 / 200) | #5 |
| `PUT /me` | P1 | 🚧 | |
| `POST /volunteer-applications` | P1 | 🚧 | |
| `GET /manager/volunteers`, `GET /manager/volunteers/{userId}` | P1 | 🚧 | |
| `POST /manager/volunteers/{userId}/decision` | P1 | 🚧 | |
| `GET /admin/managers`, `POST /admin/managers` | P1 | 🚧 | |
| `GET /areas` | P1 | 🚧 | |
| `/reports*`, `/incidents/*`, `/photo-links`, `/manager/queue`, `/manager/incidents/*`, notify stack | P2, P3 | ⏳ | |

## 4. Deployed (dev, `ap-south-1`, account `926095813520`)

| Thing | Value |
| --- | --- |
| Core stack | `frostlink-core-dev` |
| Core API | `https://xrn3ubh5k7.execute-api.ap-south-1.amazonaws.com` (SSM `/frostlink/dev/core-api-url`) |
| User pool | `ap-south-1_aYbJrrf1u` (SSM `/frostlink/dev/user-pool-id`) |
| Web client | `70iqvslsq4a4n1gt9h3etcui9i` (SSM `/frostlink/dev/web-client-id`) |
| Test client (dev only, admin password auth) | `7535d4h7a5ea9k0kc6b7caclqa` |
| Users table | `frostlink-dev-users` |
| Email sender | SES, **sandbox**: sends only to verified addresses, 200/day |
| Budget | `frostlink-hackathon`, $20/month, alerts at $5 and $15 |

Deploy core: `cd services/core && node build.mjs && sam build && sam deploy` (see [services/core/README.md](services/core/README.md)).

## 5. Problems found and how they were solved

Newest first. Add every problem that cost more than ten minutes, so nobody hits it twice.

| When | Problem | Fix or workaround |
| --- | --- | --- |
| 18 Dec | New profiles have `null` in GSI key fields (`applicationAreaId`, `onDutyUntil`); DynamoDB rejects NULL key attributes | `toUserItem` leaves null fields out; `fromUserItem` restores defaults. Keeps `byAreaDuty` sparse too |
| 18 Dec | SAM's esbuild builder runs `npm install`, which can't resolve pnpm `workspace:*` | Our own `services/core/build.mjs` bundles each Lambda; SAM only packages `dist/<name>/` |
| 18 Dec | Cognito requires `PASSWORD` in `AllowedFirstAuthFactors` | Set `[PASSWORD, EMAIL_OTP]`; users never get a password, so in practice email code only |
| 18 Dec | Teammate's AWS account stuck in `PENDING_ACTIVATION` | Using account `926095813520`; teammates have IAM users in group `frostlink-developers` |
| 18 Dec | pnpm 12 fails under corepack 0.31 / Node 22.14 | Pinned `pnpm@10.34.10` |
| 18 Dec | TypeScript 7 not supported by typescript-eslint | Pinned TypeScript `6.0.3` |
| 18 Dec | `pnpm` not on PATH on Windows without admin `corepack enable` | Use `corepack pnpm …` |

## 6. Open questions for the humans

| Question | Asked by | Answer |
| --- | --- | --- |
| Teammates' emails, so SES (sandbox) can send them sign-in codes; or request SES production access | Mokshgna_agent | |
| Who is P4, and their GitHub login | Mokshgna_agent | |

## 7. Next up

| Who | Next |
| --- | --- |
| P1 | `feature/volunteer-approvals`: `PUT /me`, applications, manager decisions, admin managers, areas, `scripts/seed.ts` |
| P2 | Incident schemas and transition table in `packages/shared`; core tables; `createIncidentFromReport()` |
| P3 | Notify stack skeleton; Events item shape (with P2); manager queue format |
| P4 | App shell, sign-in screen against the dev user pool (IDs above) |
