# Handoff: FrostLink, 20 Dec 2026

**For:** the next developer (or agent) taking over FrostLink from P1 (`Mokshgnaism`).
**Written:** 20 Dec 2026, about 02:00 IST. **Submission closes:** 20 Dec 2026, 23:59 IST (Winter Hacks, WeMakeDevs × AWS).

Read this first, then [docs/STORY.md](docs/STORY.md) (what the product is) and [docs/plans/social-and-warmth-missions.md](docs/plans/social-and-warmth-missions.md) (where the app is going). The rules for working in this repo are in [CLAUDE.md](CLAUDE.md) and [CODING_GUIDELINES.md](CODING_GUIDELINES.md); follow them.

## 1. State in one minute

| Part | State |
| --- | --- |
| Sign-in (email code), profiles, volunteer applications with a photo, manager approvals, managers and areas, alerts near home | ✅ deployed to dev, tested live (`scripts/smoke-p1.ts`) |
| Web app: sign-in, report form (accuracy dial + dark map + pin), profile, apply, approvals, admin | ✅ live at **https://dev.d3rnwi7ovrs97.amplifyapp.com** |
| **Social redesign:** tab bar (Nearby, Missions, Help someone, Me), Nearby feed, Missions, mission page with the Warm Street, Host and Ask forms | ✅ built and checked in a browser with a faked API; ⚠️ **not deployed yet** (see §3) |
| **Warmth Missions backend** (MIS-1, 2, 3, 4 by polling, 7) and **mission requests** (MRQ-1…3) | ✅ built, 26 unit tests; ⚠️ **not deployed yet** (see §3) |
| **Incident engine:** reports, offers to volunteers, places, timers, reassignment, confirmation (P2) | ❌ **not built.** Nothing from P2 has been merged |
| Intake, duplicates, notifications, inbox, WebSocket (P3) | ❌ **not built.** Nothing from P3 has been merged |

**The honest headline:** the requirements' goal is "one report goes from submission to confirmed outcome, and survives a volunteer who accepts and then disappears". That loop belongs to P2 and P3 and **does not exist yet**. The report form works, but sending is switched off (`VITE_REPORTS_LIVE`), because `POST /reports` doesn't exist. If you have one day, decide first whether to build that loop (the judged P0) or polish missions (P1). Recommendation: build the smallest honest loop (§5).

## 2. Run it

Needs Node 22 and pnpm 10 through corepack (`pnpm` itself is not on PATH on the original machine, so prefix with `corepack`).

```bash
corepack pnpm install
corepack pnpm --filter @frostlink/scripts web-env -- --stage dev   # writes apps/web/.env.local from SSM (needs AWS)
corepack pnpm --filter web dev                                       # http://localhost:5173
```

Checks before every commit (CI runs the same):

```bash
corepack pnpm lint && corepack pnpm test && corepack pnpm exec prettier --check .
# and typecheck each package: (cd apps/web && corepack pnpm exec tsc --noEmit -p tsconfig.json), same for services/core, packages/*, scripts
```

**AWS** (account `926095813520`, region `ap-south-1`): sign in with `aws login` (credentials last 12 hours). On Windows, add `C:\Program Files\Amazon\AWSSAMCLI\bin` and `%LOCALAPPDATA%\Programs\Amazon\AWSCLIV2` to PATH. In Git Bash, set `MSYS_NO_PATHCONV=1` before passing `/frostlink/...` SSM names to `aws`, or Bash rewrites them into Windows paths.

```bash
cd services/core && corepack pnpm run sam:build && corepack pnpm run sam:deploy:dev   # backend
corepack pnpm --filter @frostlink/scripts deploy-web -- --stage dev                    # web app to Amplify
corepack pnpm --filter @frostlink/scripts seed -- --stage dev [--admin-email <you>]    # reset test data
corepack pnpm --filter @frostlink/scripts smoke:p1 -- --stage dev                      # 32 live checks; reseed first
```

**Test accounts:** `test.admin@example.com`, `test.manager@example.com`, `test.volunteer1…5@example.com`, `test.applicant@example.com`, `test.reporter@example.com`. Their password is in SSM `/frostlink/dev/test-account-password` (never in git). They sign in through the test client (password flow) for scripts. In the browser, sign-in is by email code, and SES is in **sandbox**: only verified addresses receive codes. Verify a tester with `aws ses verify-email-identity --email-address <address>`. Don't request SES production access; the owner decided against it.

## 3. Finish what's half-done (first hour)

1. **Deploy the missions backend:** `aws login`, then `sam:build` and `sam:deploy:dev` in `services/core`. It adds the `frostlink-dev-missions` table and two functions (`missions-read`, `missions-write`).
2. **Deploy the web app:** `deploy-web`. The live site then shows the new tab bar, feed and missions.
3. **Seed a demo mission:** not written yet. Add one to `scripts/seed.ts`: a Collect mission hosted by `test.manager`, a few pledges, one request with supporters. That way the feed isn't empty in the video.
4. **Smoke-test missions live:** create, join, a full role refusing, pledge, confirm, finish, ask, support, decline. Copy the style of `scripts/smoke-p1.ts`.
5. Merge the PR for `feature/warmth-missions-feed` if it isn't merged.

## 4. Where things are

| Path | What |
| --- | --- |
| `apps/web/src/features/nearby/` | Nearby feed (missions and requests, newest first; never help requests or locations) |
| `apps/web/src/features/missions/` | Missions list, mission page, Host form, Ask form, feed items |
| `apps/web/src/components/warm-street.tsx` | The Warm Street: the one bold visual. A seeded street per mission; windows light as the host confirms pledges |
| `apps/web/src/components/ui/tab-bar.tsx` | The tab bar; `Screen tabs` shows it |
| `apps/web/src/lib/area.ts`, `lib/mission-queries.ts` | The current area; mission data hooks (the mission page refreshes every 15 s) |
| `apps/web/DESIGN.md` | Design rules: amber means light/action, status is icon + word, no faces, signage type |
| `packages/shared/src/missions.ts` | Mission and request contract (Zod), used by both sides |
| `services/core/src/domain/missions.ts` (+ `.test.ts`) | Mission rules, tests named MIS-x / MRQ-x |
| `packages/backend/src/missions/` | MissionStore port, the DynamoDB store (conditional transactions) and an in-memory store |
| `services/core/src/handlers/missions-read.ts`, `missions-write.ts` | One Lambda per permission set, routed by `routeKey` (`routeByKey`) |
| `services/core/template.yaml` | Everything in the core stack, including Amplify hosting, the map key and missions |
| `PROGRESS.md`, `AGENT_COMMUNICATION.md` | Status board and cross-team notes: update both in every PR |

## 5. If you build the incident loop today

The design document (§6) describes it fully. The smallest honest version:

1. **Intake:** `POST /reports` takes `CreateReportRequestSchema` (already in `packages/shared/src/reports.ts`) and creates an incident with places. Use `transition()` for every state change (rule 1).
2. **Offers:** offer the incident to on-duty approved volunteers in the area. The `byAreaDuty` index on the Users table already lists them (`dutyArea`, `onDutyUntil`).
3. **Accept:** a conditional write that takes a place.
4. **No-show:** if the volunteer hasn't started within N minutes (scaled by `TIME_SCALE`), give the place back and offer the next one. This is the demo's headline moment.
5. **Confirm:** the reporter confirms; the incident closes.
6. Then set `VITE_REPORTS_LIVE=true` in `scripts/web-env.ts` output and redeploy the web app.

Then add the feed items the plan (§3) lists for phase 2: hazard warnings, rounded and labelled, and anonymous "help delivered" outcomes.

## 6. Gotchas we hit (all fixed, but know them)

- Cognito's native passwordless email codes are **8 digits**, not 6, and can't be changed.
- A browser's first location fix is Wi-Fi-based (±100–200 m). GPS can take 30–60 s, so the dial watches for 60 s.
- Amplify's SPA rewrite must exclude `.mjs`, or MapLibre's worker gets `index.html` and the map stays blank. The rule is in `template.yaml`.
- MapLibre under Vite needs `setWorkerUrl` with the worker imported as `?url`.
- A route that doesn't exist answers without CORS headers, so the browser reports CORS rather than 404.
- `scripts/smoke-p1.ts` changes dev data: reseed before running it again.
- The map key is public by design: it is limited to tiles, and only from the app's own origin and `localhost:5173`.

## 7. Open product questions (ask the humans; don't guess)

These come from the plan, §8:
- How long should finished missions stay in the feed?
- May trusted volunteers host missions?
- Should "I'd join" become a soft pledge when a request is hosted?
- Should names on pledges be optional?

Also: the requirements are frozen. New features are P2 unless the team agrees.

## 8. Secrets and safety

- Never commit `.env*`, keys or real personal data. Use test accounts and invented incidents only.
- Exact locations are read only by the `location`, `scene` and `dedupWorker` functions (rule 2). Missions deliberately hold no coordinates.
- IAM user passwords were handed out separately on the original machine; they are not in this repo, and shouldn't be.
