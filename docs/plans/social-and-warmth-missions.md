# Plan: a social FrostLink, with Warmth Missions

**For:** whoever builds the web app next (P4, or anyone's agent).
**Status, 20 Dec 2026, about 02:00 IST:** phase 1 is built and tested on branch `feature/warmth-missions-feed` (26 domain tests; screens checked in a browser with a faked API). It is **not deployed yet**: the AWS session expired mid-deploy. Run `sam:deploy:dev` and `deploy-web` (see [HANDOFF.md](../../HANDOFF.md) §3). In the tables, ✅ means built and tested.
**Requirement IDs:** MIS-1, MIS-2, MIS-3, MIS-4 (polling, not yet live push), MIS-7 (without the photo), plus **MRQ-1…3**: mission requests, added by the team on 20 Dec at the user's request.

## 1. Why change the app

The first web app was a set of correct forms: sign in, report, profile, approvals. It worked, but it felt like a government portal, and nothing in it made you come back. The user's verdict: "the UI sucks… where are the social media like pages".

The product already has a social half in its requirements, **Warmth Missions** (MIS-1…7), but nothing had been built for it. This plan turns FrostLink from a form you fill in once into **a place your neighbourhood shows up at**. That is what a social app is for, and the "Warm Street" visual metaphor was already in the requirements.

## 2. The design concept: a street that lights up together

- **Subject:** one neighbourhood (a campus, a ward) in a North Indian winter, at night.
- **Who uses it:** students and residents (most), volunteers, managers, one admin.
- **Main job:** see what your area is doing about the cold, and join in. Reporting an emergency stays one tap away.

**The one bold element:** the **Warm Street**, a row of hand-drawn houses at night.
- On a mission page it is large: one window per confirmed contribution, and the street glows when the goal is met (MIS-4).
- In the feed, each mission shows a thin slice of its own street as its progress bar.
- At the top of Nearby, the area's street shows every window lit this week across all missions.
- The sign-in screen's street is the same drawing, so the metaphor is learned on the very first screen.

**What we deliberately don't do (the generic social kit):**

| Generic social app | FrostLink instead | Why |
| --- | --- | --- |
| Likes, hearts, counts as status | **"I'd join"** on requests, **pledges** on missions | Every tap is a commitment someone can act on |
| Leaderboards, streaks | Lit windows on a shared street | People light something together; nobody is ranked (requirements, Warm Street) |
| Profile photos and faces everywhere | Mission-type signs; first names only | The safety rules forbid photos of faces; people being helped are never shown |
| Identical floating cards with shadows | Full-width items separated by street-lamp rules; each item type has its own shape | The feed reads like a street, not a dashboard |
| Infinite scroll of strangers | One area, this week; empty states that invite you to act | Local and finite: you can see all of it |

**Tokens:** unchanged from [apps/web/DESIGN.md](../../apps/web/DESIGN.md), the "sodium lamp in fog" palette.
- **Amber (`lamp`)** means light and action: buttons, lit windows, the pin.
- **`ice`** means verified, **`ember`** means danger.
- **Type:** Atkinson Hyperlegible Next for reading, Overpass for signage (mission titles, numbers, the tab bar).

**Layout:** a mobile column, left-aligned, with a **tab bar** at the bottom:

```
┌──────────────────────────────┐
│ ISM Campus ▾          (you)  │  area sign: the feed is per area
│ ▁▂▃ street, 27 windows lit ▃▂ │  this week's street (bold element)
├──────────────────────────────┤
│ [Collect] 40 blankets        │  mission item: sign, title, when, where
│ Sat 26 Dec · Jasper hostel   │
│ ▮▮▮▯▯▯▯▯ 12 of 40 lit        │  slice of its street
│ Roles: 2 collector places    │
├──────────────────────────────┤
│ "Khichdi night near the      │  request item: a quote, not a card
│  station? I'll cook." Asha   │
│ [ I'd join · 14 ]            │
├──────────────────────────────┤
│ ✓ Lohri with the shelter     │  finished mission: result line
│   Street lit: 60 guests      │
└──────────────────────────────┘
 Nearby  Missions  (Help)  Me      tab bar; Help is the lit lamp button
```

## 3. Screens

| Screen | Path | Who | Phase |
| --- | --- | --- | --- |
| Nearby feed: area street, missions, requests, results | `/` | everyone | 1 ✅ |
| Missions: upcoming, live, finished; Ask for a mission | `/missions` | everyone | 1 ✅ |
| Mission page: Warm Street, goal, roles (join/leave), pledge, pledges list, host tools | `/missions/:id` | everyone; host tools for host/manager | 1 ✅ |
| Host a mission (from scratch or from a request) | `/missions/new` | manager, admin | 1 ✅ |
| Ask for a mission | `/missions/ask` | everyone | 1 ✅ |
| Help someone (the old report flow, unchanged) | `/report` | everyone | done |
| Me: profile, alerts near home, volunteering, managing | `/me` | everyone | done |
| Warnings near you in the feed (road blocks, disasters, rounded and labelled) | `/` | everyone | 2: needs P2/P3 incidents |
| "Help delivered" outcomes in the feed (anonymous: "Blankets reached someone near the station, 32 min") | `/` | everyone | 2: needs P2 |
| Inbox tab | `/inbox` | everyone | 2: needs P3 |
| Warmth Points (MIS-5), group photo on result (MIS-7), suggestions from unmet needs (MIS-6) | | | 3 |

## 4. Feed rules (privacy first)

**Shown:**
- missions in the chosen area (upcoming, live, and finished in the last 14 days)
- open mission requests in the area
- later: hazard warnings (rounded position, with the Unverified/Verified label) and anonymous outcomes

**Never shown:**
- help requests themselves
- anyone's exact location
- the name of anyone being helped
- photos of people
- anything from another area

A help request is a person in trouble, not content.

**Names:** each person's `displayName` (what they chose in Me; the first name by default). Full names stay between the volunteer and managers.

## 5. Warmth Missions: what was decided

The requirements define MIS-1…7. The points below were **decided by the agent on 20 Dec while the user was away**. The owner should confirm them or change them.

1. **Who hosts:** managers in their own area, and the admin anywhere (requirements, roles table). The host is the creator.
2. **Mission:**
   - type (Collect, Cook, Visit, Gather)
   - title
   - goal count (its unit follows the type: items, meals, homes, guests)
   - start date and time
   - place, as a public landmark name only (no coordinates)
   - 1–4 roles, each with a name and number of places
   - optional notes
3. **Join (MIS-2):** one role per person. Joining and leaving are allowed until the start time. A full role refuses new people.
4. **Pledge (MIS-3):**
   - Anyone signed in can pledge a quantity and a note, until the mission is finished.
   - The host or an area manager confirms a pledge, and may confirm fewer items than pledged.
   - Only confirmed items light windows.
   - Pledged and confirmed totals are shown separately.
5. **Live street (MIS-4):** the mission page refreshes every 15 s while open. A WebSocket push (P3's live channel) can replace this later.
6. **Finish (MIS-7):** the host marks the mission finished. The page then shows the result: confirmed total, everyone who took part (role members and confirmed pledgers, by display name), and the lit street. The group photo needs a `MISSION` photo kind (P2 owns photo kinds).
7. **Mission requests (new, MRQ):**
   - **MRQ-1:** anyone signed in can ask the area's managers for a mission: type, idea (20–280 characters), and an optional "by" date.
   - **MRQ-2:** others in the area can add "I'd join", once each. The count is public, so managers can see the demand.
   - **MRQ-3:** an area manager either hosts it (the new mission links back, and the request shows "Hosted") or declines it with a reason the asker sees.
8. **Cancelling** a mission isn't built yet (phase 2). Hosts can finish early.

## 6. API (built in phase 1, `services/core`)

| Route | Who | What |
| --- | --- | --- |
| `GET /missions?areaId=` | any | Missions in the area, newest first (summary with totals and role fill) |
| `POST /missions` | manager of area, admin | Create (MIS-1); `requestId` optional, marks that request HOSTED |
| `GET /missions/{missionId}` | any | Detail: roles with taken places, my role, pledges, totals |
| `POST /missions/{missionId}/join` | any | `{ roleId }`; one role per person, before the start (MIS-2) |
| `POST /missions/{missionId}/leave` | any | Leave your role, before the start |
| `POST /missions/{missionId}/pledges` | any | `{ quantity, note }` (MIS-3) |
| `POST /missions/{missionId}/pledges/{pledgeId}/confirm` | host, area manager | `{ quantity }`; lights windows |
| `POST /missions/{missionId}/finish` | host, area manager | Finish; the result shows (MIS-7) |
| `GET /mission-requests?areaId=` | any | Open, hosted and declined requests in the area |
| `POST /mission-requests` | any | Ask for a mission (MRQ-1) |
| `POST /mission-requests/{requestId}/support` | any | "I'd join", once per person (MRQ-2) |
| `POST /mission-requests/{requestId}/decline` | area manager | `{ reason }` (MRQ-3) |

**Data:** one new DynamoDB table, `Missions` (single-table):

| Item | pk | sk | Notes |
| --- | --- | --- | --- |
| Mission | `MISSION#<id>` | `MISSION` | Totals and per-role taken counts on the item; GSI `byArea` (`areaKey = MISSION#<areaId>`, `createdAt`) |
| Member | `MISSION#<id>` | `MEMBER#<userId>` | The role they hold; one per person |
| Pledge | `MISSION#<id>` | `PLEDGE#<id>` | Quantity, note, state, confirmed quantity |
| Request | `REQUEST#<id>` | `REQUEST` | GSI `byArea` (`areaKey = REQUEST#<areaId>`) |
| Support | `REQUEST#<id>` | `SUPPORT#<userId>` | Conditional put: once per person |

**Integrity:**
- Join, leave and confirm are DynamoDB **transactions with conditions**: the role isn't full, you don't already hold a role, the pledge isn't already confirmed, the mission isn't finished.
- A retry can't double-count, and every POST also carries an Idempotency-Key.

## 7. Build order

1. ✅ Shared Zod contract `packages/shared/src/missions.ts` and tests.
2. ✅ Domain `services/core/src/domain/missions.ts` with ports and in-memory tests, named after MIS/MRQ IDs.
3. ✅ Dynamo store, handlers (one Lambda per permission set: read, write), template. ⏳ Deploy to dev (the AWS session expired).
4. ✅ Web:
   - tab bar shell
   - Nearby feed
   - Missions list
   - Mission page with the Warm Street
   - Host and Ask forms
5. ⏳ **Next:**
   - Scenario test for the Collect mission (the requirements' "one Collect mission that ends in a gathering")
   - Seed a demo mission in `scripts/seed.ts`
   - Feed items for warnings and outcomes once P2/P3 ship incidents
   - WebSocket push for the street
   - Cancel a mission
   - `MISSION` photo kind for the result photo

## 8. Open questions for the humans

- Should finished missions stay in the feed longer than 14 days?
- May volunteers (not only managers) host, for example after 3 confirmed jobs?
- Should "I'd join" on a request create a soft pledge automatically when the mission is hosted? (Today it doesn't.)
- Is the display name always shown, or should pledges be anonymous by default?
