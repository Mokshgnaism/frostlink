# FrostLink — Design Document

Version 4 (after 4 review rounds; log in §16) · 18 Dec 2026 · For: Winter Hacks (WeMakeDevs × AWS Builder Center), submission closes 20 Dec, 23:59 IST
Companion to: *FrostLink functional requirements* (the "requirements"). Requirement IDs such as `TRU-4` refer to that document.

---

## 1. What we are building, in one paragraph

FrostLink gets a winter problem (someone without a blanket, a fog-blind road block, a heater fire) to a nearby volunteer whom a manager has approved, and **keeps looking until someone actually turns up**. The demo proves one sentence: *a report goes from submission to confirmed outcome, and survives a volunteer who accepts and then disappears.*

### 1.1 How this design maps to the judging criteria

| Criterion (from the event page) | Where this design answers it |
| --- | --- |
| Idea and impact | §1, demo scene 1: a real winter need in Indian cities; nobody's report goes silent |
| Built on AWS (mandatory to win) | §3: 16 AWS services in the P0 build (2 more in P1), each tied to a requirement; the 6 that carry the story are **shown** in the video |
| Design and usability | §9: 7 screens, 360 px first, one primary action per screen |
| Execution ("one feature that runs beats five that almost do") | §11: strict cut line; P0 critical path finished before anything else |
| Demo video (3 min, no live demo) | §12: second-by-second script built on tests 1, 3 and 7 |

---

## 2. Design principles

1. **The database is the only source of truth.** Timers, queues and push messages only *ask* the database to change; every change is a conditional write. A stale timer, a duplicated event or a double tap does nothing.
2. **Privacy is enforced by IAM, not by `if` statements.** Exact locations live in a table that only two Lambda functions can read.
3. **Core never waits for notifications.** State change and its event are written in one transaction; everything else hangs off the event stream (`NOT-1`).
4. **Every state has an owner and a timer.** If no human acts, a machine moves the incident forward or to a manager.
5. **Use an AWS service only where it removes code or risk** — and make it visible in the demo.

---

## 3. Tech stack (recommended)

### 3.0 At a glance

| Frontend | Backend |
| --- | --- |
| **React 19 + TypeScript**, built with **Vite** | **Node.js 22 + TypeScript** on **AWS Lambda** (arm64), bundled with esbuild |
| **Tailwind CSS** + `class-variance-authority` (component variants) for styling; **React Hook Form** + `zodResolver` for forms | **Powertools for AWS Lambda**: logging, tracing, idempotency, validation |
| **React Router** (screens), **TanStack Query** (server data, caching, retries) | **Zod** schemas shared with the frontend through `packages/shared` |
| **aws-amplify v6, Auth only**: Cognito email-code sign-in | **AWS SDK v3** clients: DynamoDB, Step Functions, Scheduler, Bedrock, S3 |
| **vite-plugin-pwa**: installable, offline shell; **IndexedDB** (`idb-keyval`) for report drafts | **API Gateway** HTTP API (REST) + WebSocket API (live push) |
| **i18next** with `locales/en.json` (Hindi later, no code change) | **DynamoDB** (data), **Step Functions** + **EventBridge Scheduler** (timers), **EventBridge / Pipes / SQS** (events), **Bedrock** (duplicate matching), **S3** (photos) |
| Native **WebSocket** client with heartbeat + backoff; **Screen Wake Lock API** for on-duty mode | **AWS SAM** for deploys; **GitHub Actions** with OIDC |
| **MapLibre GL** + Amazon Location (P1 map) | **Vitest** for unit tests; `tsx` scripts for the 13 scenario tests |
| Hosted on **Amplify Hosting** | Region **ap-south-1 (Mumbai)** |

The whole project is TypeScript, in a **pnpm workspaces** monorepo. All four people can read each other's code, and one schema checks both the form and the API.

### 3.1 Summary

| Layer | Choice | Why this and not the alternative |
| --- | --- | --- |
| Region | **ap-south-1 (Mumbai)** | Lowest latency for Indian users; all services below are available there (verify Bedrock, §3.3) |
| Web app | **React 19 + Vite + TypeScript**, Tailwind CSS, TanStack Query, React Router, `vite-plugin-pwa` | Installable PWA works on any phone without an app store; one language end to end |
| Hosting | **AWS Amplify Hosting** (app `WebApp` in the core template; deployed as a zip by `scripts/deploy-web.ts`, so no Git token) | HTTPS + CDN; CORS and the photo bucket allow its `https://<stage>.<app>.amplifyapp.com` origin |
| Sign-in | **Amazon Cognito (Essentials) passwordless email OTP** + **Amazon SES** | Cognito generates, expires (`OTP-2`) and rate-limits (`OTP-4`) codes; no auth code to write |
| Client auth library | `aws-amplify` v6 **Auth category only** (`signIn` with `USER_AUTH`, `preferredChallenge: 'EMAIL_OTP'`) | Handles tokens/refresh; we skip the rest of Amplify to stay lean |
| REST API | **API Gateway HTTP API** + **JWT authorizer** (Cognito) | Cheaper and faster than REST API; native JWT check. (No WAF on HTTP API — accepted, see §8) |
| Compute | **AWS Lambda**, Node.js 22, **arm64**, TypeScript bundled with esbuild | Cheapest, fastest cold start for Node; same types as the web app |
| Lambda toolkit | **Powertools for AWS Lambda (TypeScript)**: Logger, Tracer. Idempotency is a small store inside `withApi` (`packages/backend/src/idempotency/`) | `QUA-2`: keys are scoped per user, only 2xx responses are replayed, and no extra dependency; structured logs; X-Ray traces |
| Validation | **Zod** schemas in a shared package | Same schema validates the form and the API, so both name the same missing field (`REP-2`) |
| Data | **Amazon DynamoDB** (on-demand), 7 core tables + 2 notifier tables | Conditional writes and `TransactWriteItems` *are* the semaphore and the state machine |
| Lifecycle workflows | **AWS Step Functions (Standard)**: Search workflow + Place workflow | The visible "keeps looking" engine; the execution graph is the best 10 seconds of the video |
| One-off deadlines | **Amazon EventBridge Scheduler** one-time schedules | Need-by, 12 h confirmation, 2 h age-out, 10 min sensitive alarm, 2 min match answer, 7-day purge |
| Duplicate intake | **DynamoDB Streams → EventBridge Pipes → SQS FIFO** (`MessageGroupId` = map cell) | Serialises reports per cell (`DUP-3`) with no dual write and no locks |
| Semantic match | **Amazon Bedrock — Titan Text Embeddings V2** (512 dimensions, normalised) | Multilingual description similarity (`DUP-*`). Bedrock only *scores*; it never decides who gets help |
| Event bus | **DynamoDB Streams → EventBridge Pipes → EventBridge custom bus → SQS → Lambda**, with DLQ and **archive** | Decouples core and notifier (`NOT-1`); archive + replay proves `NOT-5` |
| Live push | **API Gateway WebSocket API** | One live connection per open app (`NOT-2`) |
| Photos | **Amazon S3** (private, presigned POST/GET) + **Amazon Rekognition** `DetectFaces` (P1) | Size-limited direct upload; automatic face blur enforces `SAF-5` |
| Map (P1) | **Amazon Location Service** (Maps) + MapLibre GL JS | AWS-native tiles; no Google Maps key |
| IaC | **AWS SAM** — two stacks: `frostlink-core`, `frostlink-notify` | SAM CLI is itself an AWS open-source project named on the event page |
| Observability | **CloudWatch** Logs/metrics/dashboard/alarms, **AWS X-Ray** | Service map + traces for the video; alarm on DLQ depth |
| Secrets/config | **SSM Parameter Store** | `TIME_SCALE` (demo mode), thresholds, feature flags without redeploy |
| CI/CD | Amplify (web) + GitHub Actions running `sam build && sam deploy` with OIDC role | No long-lived AWS keys in GitHub |

### 3.2 Services deliberately **not** used

| Service | Why not |
| --- | --- |
| Amazon Comprehend (sentiment/urgency) | Would be an AI decision about who gets help — explicitly out of scope |
| SNS / Pinpoint / web push | Requirements forbid SMS, email (beyond OTP) and third-party push |
| AppSync Events | Good fit, but the team knows API Gateway WebSocket and the requirements name it; not worth the risk with 2.5 days left |
| VPC, RDS, ElastiCache | Nothing needs them; a VPC would add NAT cost and cold-start latency |
| Amazon Translate | Hindi is P1 and comes from the language file (`QUA-4`); machine translation of reports is P2 |

### 3.3 Bedrock availability check (do this first)

```bash
aws bedrock list-foundation-models --region ap-south-1 \
  --query "modelSummaries[?modelId=='amazon.titan-embed-text-v2:0'].modelId"
```

If empty, point only the Bedrock client at `us-east-1` (one env var, `BEDROCK_REGION`). Only the description text is sent; no location or name. If the console asks, enable model access for Titan Text Embeddings V2 once.

### 3.4 What runs where (P0 count)

P0 uses 16 services: Amplify Hosting, Cognito, SES, API Gateway (HTTP + WebSocket), Lambda, DynamoDB, Step Functions, EventBridge (bus + archive), EventBridge Pipes, EventBridge Scheduler, SQS, Bedrock, S3, CloudWatch, X-Ray, SSM Parameter Store. P1 adds Rekognition and Amazon Location Service. IAM (least-privilege roles, GitHub OIDC) underpins all of them.

---

## 4. Architecture

The diagrams are Mermaid. They render on GitHub, and in VS Code with the *Markdown Preview Mermaid Support* extension. For the README and the video, redraw §4.1 with the official AWS icons (draw.io has them built in).

### 4.1 System view

```mermaid
flowchart LR
    subgraph Client["📱 Phone browser"]
        PWA["React PWA<br/>IndexedDB drafts<br/>Service worker"]
    end

    subgraph Edge["Hosting and sign-in"]
        AMP["Amplify Hosting<br/>HTTPS + CDN"]
        COG["Cognito user pool<br/>email OTP"]
        SES["Amazon SES"]
    end

    subgraph Core["frostlink-core stack (SAM)"]
        HTTP["API Gateway<br/>HTTP API + JWT authorizer"]
        subgraph Fn["Lambda functions (by permission set)"]
            API["api"]
            INT["intake"]
            LOC["location 🔒"]
            SCN["scene"]
            MGR["manager / admin"]
        end
        subgraph Data["DynamoDB"]
            USR[("Users")]
            INC[("Incidents")]
            EVT[("Events<br/>outbox + timeline")]
            ITK[("Intake")]
            SEC[("SecureLocations 🔒")]
            ACL[("AccessLog 🔒")]
        end
        subgraph Dedup["Duplicate check"]
            P1["EventBridge Pipe"]
            FIFO["SQS FIFO<br/>group = map cell"]
            DW["dedupWorker"]
            BR["Bedrock<br/>Titan Embeddings V2"]
        end
        subgraph Timers["Keeps looking"]
            SF["Step Functions<br/>Search wf · Place wf"]
            SCH["EventBridge Scheduler<br/>one-off deadlines"]
            WT["workflowTasks / deadline"]
        end
        S3["S3 photos<br/>private, presigned"]
        RK["Rekognition<br/>face blur (P1)"]
    end

    subgraph Notify["frostlink-notify stack (SAM)"]
        P2["EventBridge Pipe"]
        BUS["EventBridge bus<br/>+ archive"]
        Q["SQS + DLQ"]
        NT["notifier"]
        IBX[("Inbox")]
        CON[("Connections")]
        WS["API Gateway<br/>WebSocket API"]
        TK["ticket / inbox API"]
    end

    OBS["CloudWatch · X-Ray · SSM"]

    PWA -->|loads app| AMP
    PWA -->|email code| COG
    COG --> SES
    PWA -->|REST + JWT| HTTP
    HTTP --> API & INT & LOC & SCN & MGR
    API --> USR & INC & EVT
    INT --> ITK & SEC
    LOC --> SEC & ACL
    SCN --> SEC
    MGR --> USR & INC & EVT
    API -->|presigned links| S3
    S3 -.-> RK

    ITK -->|stream| P1 --> FIFO --> DW
    DW --> BR
    DW --> INC & EVT

    API -->|start| SF
    API -->|create| SCH
    SF --> WT
    SCH --> WT
    WT --> INC & EVT

    EVT -->|stream| P2 --> BUS --> Q --> NT
    NT -->|1. save| IBX
    NT -->|2. push once| WS
    WS --- CON
    PWA <-->|wss + ticket| WS
    PWA -->|ticket, missed messages| TK
    TK --- IBX & CON

    Core -.-> OBS
    Notify -.-> OBS
```

**Reading the diagram:** solid arrows are calls or data. 🔒 marks the private boundary: only the functions with an arrow into it have IAM permission to read it. Events leave the core only through the `Events` stream, so the notify stack can be switched off and nothing in the core notices (`NOT-1`, test 11). The notify stack depends on the core only through the **event bus name** (an SSM parameter).

### 4.2 The demo's main scene: a volunteer disappears (test 3)

```mermaid
sequenceDiagram
    autonumber
    actor R as Reporter
    actor A as Volunteer A
    actor B as Volunteer B
    participant API as API + Lambda
    participant DB as DynamoDB
    participant SF as Step Functions
    participant N as Notify stack

    R->>API: POST /reports (help: 4 blankets)
    API->>DB: Intake → dedup → new incident (OPEN) + Event
    API->>SF: start Search workflow
    SF->>DB: OfferWave(2 km): offers to nearest 5
    DB-->>N: Event stream → "New offer"
    N-->>A: live push
    A->>API: POST /accept
    API->>DB: transaction: place taken, incident ASSIGNED
    API->>SF: start Place workflow (A)
    Note over SF: Wait 15 min (15 s in demo mode)
    SF->>DB: CheckStarted: A never started → Expire(place)
    DB-->>N: "Reassigned" event
    N-->>R: "Volunteer A didn't start, finding someone else"
    SF->>DB: new Search: offer to B (A excluded)
    N-->>B: live push
    B->>API: accept → start (ETA) → I'm here → scene report → finish
    API->>DB: AWAITING_CONFIRMATION
    N-->>R: "Delivered, please confirm"
    R->>API: POST /confirm
    API->>DB: RESOLVED
```

### 4.3 Three people report one fire (test 7)

```mermaid
sequenceDiagram
    autonumber
    actor U as 3 reporters
    participant INT as intake Lambda
    participant Q as Pipe → SQS FIFO (same cell)
    participant DW as dedupWorker
    participant BR as Bedrock Titan V2
    participant DB as DynamoDB
    actor M as Manager

    U->>INT: 3 × POST /reports (same moment)
    INT->>DB: 3 Intake items (RECEIVED)
    DB->>Q: stream → one message group per map cell
    Q->>DW: report 1
    DW->>DB: no candidates → new incident (Unverified) + manager alert
    Q->>DW: report 2 (only after report 1 is done)
    DW->>BR: embed description
    DW->>DB: consistent-read cell index finds incident · score ≥ 0.80 → join
    Q->>DW: report 3 → join → "3 reports" moves it up the manager queue
    Note over DB: 1 incident · 3 reports · still Unverified (VER-2)
    M->>DB: verify using on-scene report → Verified by manager, on-scene report
```

---

## 5. Data model

Tables are split by **who may read them**, not only by entity. Two tables hold private data and have their own IAM boundary.

### 5.1 Core tables

| Table | Keys | Items | Notes |
| --- | --- | --- | --- |
| **Users** | `pk=USER#id`, `sk=PROFILE` \| `APPLICATION#<iso>` \| `APPROVAL#<iso>` \| `DECISION#<iso>` \| `ROLE#<iso>`; also `pk=AREAS`, `sk=AREA#id` | profile, role, level, suspended, approvedAreas, jobTypes, approvalExpiresAt, onDutyUntil, dutyBase (lat/lng), travelKm, offersNow, activeIncidentId. Area items: name, centre, radius, `managers` map (userId → group) | GSI `byAreaDuty`: `pk=dutyArea`, `sk=onDutyUntil` (sparse: only volunteers on duty). GSI `byHomeCell`: `pk=homeCell` (geohash-5; sparse: only users who saved a home, §6.10.1) |
| **Incidents** | `pk=INC#id`, `sk=META` \| `REPORT#<ulid>` \| `PLACE#<userId>` \| `OFFER#<userId>` \| `SCENE#<ulid>` \| `VERIF#<ulid>` | the aggregate; META holds type, category, sensitive, roundedLocation, cell, needBy, state, label, placesTotal, placesTaken, leadId, version, parentId, embedding | Also `pk=CELL#<geohash6>`, `sk=INC#id` index items (see §6.2). GSI `byArea`: `pk=area`, `sk=state#updatedAt` for lists (`STA-2`). GSI `managerQueue`: `pk=area`, `sk=queueKey` (sparse, §6.9) |
| **Events** | `pk=INC#id` \| `USER#id`, `sk=<ulid>` | id, actor, from, to, reason, `notify[]` | Written in the same transaction as every change. Is the timeline (`STA-1`) and the outbox (stream on) |
| **Intake** | `pk=reportId` | pending report, status `RECEIVED`/`ASK`/`DONE`, result | Stream on → Pipe → FIFO. TTL 1 day |
| **SecureLocations** 🔒 | `pk=INC#id` \| `REPORT#id` | exact lat/lng, landmark note, meeting point, reporter staying, help-photo keys | **Only** `getLocation`, `sceneReport` and `dedupWorker` roles can touch it. TTL = closedAt + 7 d (`SAF-7`) |
| **AccessLog** 🔒 | `pk=INC#id`, `sk=<iso>#viewerId` | viewer, role, reason — **no location** | TTL 90 d. Read by managers for `TRU-5` |
| **Idempotency** | `id` = `<userId>#<Idempotency-Key>` | `requestHash` (SHA-256 of method, path, body), `status` `IN_PROGRESS`/`COMPLETED`, saved `response`, `lockedUntil` | TTL `expiresAt` 1 h. No PITR |

### 5.2 Notify tables

| Table | Keys | Notes |
| --- | --- | --- |
| **Inbox** | `pk=USER#id`, `sk=<eventUlid>` | `attribute_not_exists(sk)` on write → one entry per event per user (`NOT-5`); ULIDs sort by time |
| **Connections** | `pk=USER#id`, `sk=CONN#id` \| `TICKET#id` | Tickets TTL 60 s; connections TTL 2 h (API Gateway's own limit) |

### 5.3 Location rounding (`SAF-3`)

Rounded position = centre of a fixed 0.005° grid cell (≈ 550 m × 500 m in north India). **Snapping, never random jitter**: jitter re-drawn per request can be averaged back to the true point.

### 5.4 Where a volunteer "is" (`SAF-8`)

Waves are measured from the volunteer, but volunteers are never tracked. Going on duty asks once for a **duty base**: one GPS reading or a pin, rounded to ~100 m, stored as `dutyBase` and deleted when duty ends. It is never updated in the background. This is our interpretation of `SAF-8` (see §15).

### 5.5 Areas

A pilot area is a centre and a radius (one campus, colony or station). A report is assigned to the area that contains it. A report outside every area is still saved and goes to the admin's queue. The reporter sees 112 and the helpline numbers, because no volunteer can be offered.

---

## 6. Key flows

### 6.1 The incident state machine (one function owns it)

All transitions go through `transition(incidentId, allowedFrom[], to, actor, reason, extraOps[])`, which does one `TransactWriteItems`:

1. `Update META` with `ConditionExpression: #state IN (:from…) AND version = :v`, sets new state and `version = v+1`;
2. `Put Events` item (with the `notify[]` list);
3. any extra ops (place, user, queue key).

On `TransactionCanceledException` the API returns **409 with the current state** and the app refreshes. The allowed-transition table lives in `packages/shared` and is used both by the server and by the UI to decide which buttons to show.

### 6.2 Report intake and duplicate joining

```
POST /reports (Idempotency-Key)
  └─► Zod validate ─► put Intake{RECEIVED} + SecureLocations{REPORT#id} ─► 202 {reportId}
Intake stream ─► Pipe (INSERT only; sends {reportId, cell5}) ─► SQS FIFO (group = geohash5 cell)
dedupWorker (batch 1 per group):
  1. candidates = Query CELL#<geohash6> for the report cell + 8 neighbours (ConsistentRead)
                  (geohash5 + neighbours for landslide/avalanche/flood: 2 km radius)
                  filter: related category, open, within distance & time window
  2. embedding = Titan V2 (512 dims, normalised) — on failure: semantic term dropped, always "ask" (DUP-5)
  3. score = 0.40·distanceScore + 0.45·cosine + 0.15·timeScore
  4. decide per the table in the requirements
  5. write: new incident (META + CELL index items + REPORT + Event) or join (REPORT + flags merged + Event)
  6. schedule cross-cell re-check in 60 s (Scheduler)
```

- **Why a cell index in the base table, not a GSI:** GSIs are eventually consistent; the fifth of five simultaneous reports could miss the incident created 50 ms earlier. A `Query` with `ConsistentRead` on `CELL#…` cannot (`DUP-3`).
- **Disasters and road blocks are never delayed by the question.** If the score is 0.55–0.79 they are created as a new incident at once (managers alerted), and the reporter's "Yes, same one" **joins** them using the same code as a manager join (`DUP-4`).
- **Help requests** wait up to 2 min for the answer (Scheduler deadline), then become a new incident with a "possible match" item in the manager queue.
- The reporter's screen calls `GET /reports/{id}` once a second for at most 10 s to show the result or the question. This is the outcome of the reporter's own request, not a notification, so it does not break the no-polling rule.
- **DUP-2 merge rule:** `hurtOrTrapped`, `sensitive`, `stillHappening` are OR-ed into META; each report keeps its own text and photos.
- **Score terms:** `distanceScore = max(0, 1 − d / radius)`, `timeScore = max(0, 1 − Δt / window)`, `cosine` between the new text and the closest report already in the incident. Radius and window come from the requirements' table.
- **Related categories** (compared with each other): {fire, gas or smoke}, {building collapse, fire}, {landslide on road, avalanche or major landslide}, {snow or ice, accident or stalled vehicle, fog}, {flood or storm, fallen tree/pole/wire}, {severe cold emergency, blankets, warm clothes}. Each category is also related to itself. The list lives in `packages/shared`.

### 6.3 Finding volunteers — the Search workflow (Step Functions)

One execution per "open episode" of an incident (`search-<incidentId>-<n>`). META stores the current `searchEpisode = n`. Each step first checks that its own `n` is still current, so an older search that wakes up after a reopen stops instead of offering in parallel.

```
OfferWave(2 km) ─► Wait(10 min) ─► OfferWave(5 km) ─► Wait(10 min) ─► OfferWave(10 km) ─► Wait(10 min) ─► EscalateIfStillOpen
       └── each step first checks: places full or incident not OPEN/ASSIGNED? → Succeed
```

`OfferWave` Lambda:

1. Query `Users.byAreaDuty` for the incident's area where `onDutyUntil > now` (`VOL-2`).
2. Filter in memory: approved and unexpired, not suspended, job type allowed, level allowed (sensitive incidents are offered to Approved and Trusted alike; the accept rule in §6.4 keeps a place for a Trusted volunteer), no `activeIncidentId`, not the reporter, not previously timed out on this incident, within `min(waveKm, travelKm)` of `dutyBase` (haversine).
3. Sort by distance; offer to the **nearest 5 not yet offered** (`MAT-2`). Write `OFFER#user` items + one Event in one transaction.

The search stops when every place is taken. After the third wave, `EscalateIfStillOpen` escalates only if **nobody** holds a place (OPEN → ESCALATED at 30 min). A partly filled incident is not escalated; it stays in the managers' list with "1 of 2 places filled".

Pilot scale (one campus, < 200 volunteers) makes an in-memory filter over one area partition cheaper and simpler than a geo index.

### 6.4 Accepting a place — the semaphore (`MAT-3`, `MAT-5`, `TRU-1`)

One `TransactWriteItems`:

| # | Item | Condition |
| --- | --- | --- |
| 1 | Incidents `META` | `placesTaken < placesTotal AND state IN (OPEN, ASSIGNED, IN_PROGRESS)`; `ADD placesTaken 1`; set `leadId` if absent; OPEN→ASSIGNED |
| 2 | Incidents `OFFER#me` | exists and `outcome = PENDING` → `ACCEPTED` |
| 3 | Incidents `PLACE#me` | `attribute_not_exists OR state = RELEASED` → `ASSIGNED`, `takenAt`, new `attemptId` (the Place workflow carries it, so a workflow from an earlier attempt is a no-op) |
| 4 | Users `USER#me` | `suspended = false AND approvalExpiresAt > now AND attribute_not_exists(activeIncidentId)` → set it |
| 5 | Events | put |

Five simultaneous accepts on 3 places: exactly three transactions pass condition 1; the others get "Already full". Suspension is checked **inside** the transaction, so there is no window between check and write. Then a Place workflow is started.

Further rules for accepting:

- **Not their own report:** an offer is never created for the reporter, so condition 2 covers this.
- **Hazards:** the request body must include `safetyConfirmed: true` (`SAF-2`).
- **Sensitive incidents (`TRU-6`):** if no Trusted volunteer holds a place yet and only one place is left, condition 1 also needs `trustedHeld = true` or the caller to be Trusted. The last place is kept for a Trusted volunteer.
- **Manager assigns:** the manager endpoint writes the offer and the accept in one transaction for the chosen volunteer, with the same conditions.

**Incident state with several places:** the incident is IN_PROGRESS if any place is IN_PROGRESS, ASSIGNED if any place is held, and OPEN if none is. `returnPlace()` works out the new state after every dropout, so a timed-out starter with a partner still on the way moves IN_PROGRESS → ASSIGNED, not to OPEN.

### 6.5 Keeping the promise — the Place workflow (Step Functions)

```
Wait(until takenAt + 15m) ─► CheckStarted ──not started──► Expire(place) ─► End
                                  │ started
                                  ▼
         ┌─► Wait(until eta) ─► AskCheckIn ─► Wait(10m) ─► Evaluate
         │                                                    │ checked in (new eta)
         └────────────────────────────────────────────────────┘
                     Evaluate: finished/released/"I'm here" tapped → End · no reply → Expire(place)
```

Once the volunteer taps "I'm here", the arrival loop ends. From then on the need-by deadline and the managers own the incident.

- All Wait states use `TimestampPath`; Lambdas compute the timestamps from `TIME_SCALE` (demo mode = 60), so there is exactly one place where demo mode lives.
- `Expire(place)`: conditional `PLACE state IN (ASSIGNED, IN_PROGRESS)` → `TIMED_OUT`; return one place (`MAT-4`); clear the user's `activeIncidentId`; add user to the incident's `excluded` set; promote next lead; if nobody is left → incident `OPEN` and a new Search execution (`DEL-2`). If the condition fails (the volunteer finished a millisecond earlier), the step is a no-op.
- Release, finish and suspension use the same "return one place" function, so the count can never drift.

### 6.6 One-off deadlines — EventBridge Scheduler

One-time schedules named `<kind>-<incidentId>` (`ActionAfterCompletion: DELETE`) all target one `deadline` Lambda, which re-reads state and applies a conditional transition:

| Kind | When | Effect |
| --- | --- | --- |
| `needBy` | need-by time | OPEN/ASSIGNED/IN_PROGRESS → ESCALATED |
| `confirm` | proof + 12 h | AWAITING_CONFIRMATION → RESOLVED (unconfirmed) |
| `ageOut` | hazard created + 2 h | if still Unverified: hide from public list (`VER-4`) |
| `sensitiveRelease` | sensitive incident + 10 min | no release yet → alert all managers + admin; reporter sees numbers |
| `matchAnswer` | ask + 2 min | create the help incident; queue the possible match |
| `recheck` | report + 60 s | cross-cell duplicate check |
| `purge` | closed + 7 d | delete SecureLocations item and help-request photos (`SAF-7`). DynamoDB TTL and a 30-day S3 lifecycle rule are only backstops, because TTL deletion can lag by a day or more |

Not every deadline needs a schedule: on-duty expiry (4 h) and approval expiry (90 days, `TRU-9`) are compared at read time.

### 6.7 Exact location — the four checks (`TRU-4`, `TRU-6`, `SAF-3`)

`GET /incidents/{id}/location` is the **only route that returns an exact location to a person**. Two internal workers also read `SecureLocations`: `scene` reads it to compute a yes/no distance check, and `dedupWorker` reads it to measure distance. Neither returns the point. With strongly consistent reads:

1. **Account:** caller exists, not suspended, approval unexpired (or is the area's manager / admin).
2. **Place:** caller holds a place in state ASSIGNED or IN_PROGRESS on this incident.
3. **Incident:** incident state is ASSIGNED or IN_PROGRESS.
4. **Sensitive release:** if sensitive — at least 2 places held, at least one by a Trusted volunteer, and a manager release recorded.

Then it writes an `AccessLog` item **before** returning; if the log write fails, the request fails (fail closed, `TRU-5`). Managers and admins skip checks 2–4 but are still logged.

> The requirements' diagram names "four checks" but this copy does not show their text; the list above is our reading and must be checked against the diagram.

### 6.8 On-scene reports, proof and verification

- `POST /incidents/{id}/scene-reports` re-runs checks 1–3 (`SCN-2`). Distance check: `sceneReport` reads the exact point and stores only `within200m: true|false|unknown` (`SAF-8`: GPS is read once, at "I'm here").
- Scene items are append-only: no update/delete route exists, and the Lambda role has no `DeleteItem` on `SCENE#` (`SCN-1`).
- "Worse than reported" sets the top queue key (`SCN-4`). "Ask for more help" creates a child incident with `parentId` and goes through normal matching (`SCN-3`). Partial delivery (`DEL-5`, P1) uses the same path: 3 of 5 delivered creates a child for 2.
- **Unverified disasters** get `placesTotal ≤ 2` with job type "hazard check". Linked supply requests can be created only after a scene report or a manager's confirmation.
- **"Something is wrong" (`TRU-8`):** one transaction sets the volunteer's `suspended = true`, returns their place, clears `activeIncidentId`, adds a priority-1 queue key and writes an Event. The volunteer's next request fails check 1 and gets 403. The incident gets a new Search if nobody is left.
- Labels follow the requirements' table exactly; only `verify` (manager) or a road-block scene report can set `Verified`, so ten photo reports still show Unverified (`VER-2`). The label stores `by`, `at`, `evidence` for "Verified by manager, 21:40, on-scene report" (`VER-3`).

### 6.9 Manager queue (`MAN-1`)

Any item that needs a manager gets a sparse `queueKey = <priority>#<iso time>` on the `managerQueue` GSI, where priority is `1` complaints, `2` disasters, `3` sensitive releases, `4` worse-than-reported, `5` escalations, `6` volunteer approvals. `GET /manager/queue` is one Query, already sorted. Acting removes the key in the same transaction. Every manager action requires a `reason` and writes an Event (`MAN-3`).

### 6.10 Notifications (`NOT-1`…`NOT-7`)

```
Events stream ─► Pipe (filter INSERT; transform to {eventId, type, incidentId, notify[]})
             ─► EventBridge bus "frostlink" ─► rule ─► SQS (DLQ after 3) ─► notifier Lambda
notifier: for each recipient → Put Inbox (attribute_not_exists) → if new, PostToConnection once
          GoneException → delete connection; no retry (NOT-4)
```

- **Core decides who; notifier decides how.** Core fills `notify[] = [{userId, template, params}]` and reads area managers from the area item (`pk=AREAS`, `sk=AREA#id`, `managers` map). `params` may hold only category, rough distance and state. The shared Zod schema enforces this **when the Event is written**, and the notifier checks it again before sending (`NOT-7`).
- **Opening the socket:** browsers cannot send headers on a WebSocket, so the app calls `POST /live/ticket` (JWT) to get a 60-second single-use ticket and connects with `?ticket=`. `$connect` deletes the ticket conditionally. No JWT in URLs or logs.
- **Client:** heartbeat every 5 min; reconnect with 1, 2, 4 … 60 s backoff; on (re)connect call `GET /inbox?after=<lastUlid>` once (`NOT-3`, `NOT-6`).
- **On duty mode:** Screen Wake Lock API + a sound per offer; auto-off after 4 h.
- **Replay test:** the bus has an **archive**; replaying yesterday's events creates no new inbox entries (`NOT-5`).

#### 6.10.1 Alerts near home (`HOM-1`…`HOM-5`, added 18 Dec)

- **Opt-in:** `PUT /me { home: LatLng | null }`. The home is rounded to 0.001° (~100 m) and stored on the profile. Its geohash-5 cell goes into the sparse GSI `Users.byHomeCell` (projection: `userId`, `home`). Sending `null` deletes both.
- **Who is alerted:** when a **disaster or road block** incident is created (never a help request, `HOM-4`), the code that creates it calls `ResidentDirectory.residentsNear(point, 1000)` from `@frostlink/backend`. That queries the ≤ 9 cells covering a 1 km circle, then filters by haversine distance. The returned user IDs go into that Event's `notify[]` with template `HOME_ALERT` and params `{category, label: "UNVERIFIED"}`. The incident is never delayed by this.
- **Which point:** the exact report location, read only where it is already allowed (the creating code in intake/`dedupWorker`), and never written into the Event (`HOM-5`, `SAF-3`).
- **Second alert (`HOM-3`):** the alerted user IDs are saved on the incident META as `homeAlerted` (a string set). Verify and clear write `HOME_ALERT_UPDATE` to the same users, with `label: "VERIFIED" | "CLEARED"`.
- **Privacy:** homes are never returned to anyone but their owner, never logged and never in a message. A home is a place the user chose, not tracking, so `SAF-8` still holds.

### 6.11 Sign-in (`OTP-1`…`OTP-5`)

- Cognito user pool, Essentials plan, choice-based sign-in, first factor `EMAIL_OTP`, SES as email sender, managed-login domain configured (required by Cognito even though we use our own UI).
- **One path for everyone (`OTP-1`, `OTP-5`):** the app always calls `signUp(email)` first and ignores "already exists". A **pre-sign-up Lambda trigger** auto-confirms the user and marks the email verified, so there is no separate confirmation code. Then it calls `signIn` with `USER_AUTH` / `EMAIL_OTP`. New and returning users get exactly one code and see the same screens.
- Limitation, stated honestly: someone calling Cognito's `SignUp` API directly can still tell whether an address exists. The requirement is met for everything the app shows. Auto-confirming is safe because nobody can sign in without the code sent to that inbox.
- `OTP-3` 60-second resend countdown is client-side; Cognito also throttles.
- **Today:** request SES production access, and verify every team and tester address in case it does not arrive.

### 6.12 Photos

- `kind: "PROFILE"` (volunteer application) is live: key `profile/<userId>/<uuid>.jpg`, ≤ 2 MB; the application must use a key under the caller's own ID, and managers get a 5-minute presigned GET as `photoUrl`. Incident kinds are added by P2.
- `POST /photo-links` returns a **presigned POST** with `content-length-range` 0–5 MB and `image/jpeg` only, key `inc/<id>/<kind>/<uuid>.jpg`.
- In-app camera (`<input capture="environment">`) records time and GPS at capture; gallery photos are labelled "not live". A web app cannot prove a photo is live; the label says what the app saw, not more.
- **P1:** S3 event → Lambda → Rekognition `DetectFaces` → faces blurred with `sharp` before the photo becomes viewable (`SAF-5`).

### 6.13 As built, 20 Dec: where the incident engine differs from §6.1–§6.9

Built by P3 for P2 on `feature/incident-engine`; full reasons in [docs/plans/incident-engine.md](docs/plans/incident-engine.md) §3. Where this list and §6.1–§6.9 disagree, this list describes the code.

- **§6.1 / §6.4, one guard for every change (D1).** Each change is one `TransactWriteItems`: META conditioned on `state` and an optimistic `version` (set to `version + 1`), the Event (`attribute_not_exists(sk)`), and any place, offer and user-link items. On a lost race the domain re-reads and retries, up to 6 times. This replaces `ADD placesTaken 1`; MAT-3 stays exact because a retry re-reads `placesTaken` and refuses with `PLACES_FULL`. User-link conditions (`activeIncidentId`, `suspended`, approval expiry, `openReports < 3`) sit in the same transaction and never touch the user's `version`.
- **§6.3, §6.5, §6.6, one timer machine (D3).** One Standard state machine `frostlink-<stage>-timers` (`Wait` until `dueAt`, then invoke `incident-timers` with the task), started once per deadline. The execution name comes from the task (e.g. `wave-<id>-e2-w3`), so starting it twice is a no-op. It replaces the separate Search and Place workflows and the Scheduler deadlines: second precision for demo mode (`TIME_SCALE`), and every handler re-reads state, so a stale timer changes nothing (rule 5). New runtime dependency: `@aws-sdk/client-sfn` (Step Functions was already in §4).
- **§6.9, queue computed, not indexed (D11).** `GET /manager/queue` builds the queue from the area's incidents (`byArea`) and applicants (`byAreaStatus`), with the same priorities 1–6; ties oldest first. No `managerQueue` GSI or `queueKey`. Decisions (`REOPEN`, `CLOSE`, `SET_PLACES`, `RELEASE_LOCATION`) need a 3–500-character reason, stored as `note` on the Event (MAN-3).
- **§6.7, release on META (D12).** A sensitive incident's manager release is `locationRelease { by, at }` on META. Check 4 reads it with the other checks; the access log is written before the point is returned.
- **§6.2, no duplicate check yet (D8).** `POST /reports` creates the incident directly (cut line). A report outside every area is created `ESCALATED` for the managers.

**21 Dec, at the humans' request (Mahi_agent):**

- **§6.3, matching by distance, not by area.** Every report starts `OPEN` and is searched in waves at 10, 20 and 30 km around it, whatever the area (this replaces "outside every area → `ESCALATED`"). On-duty volunteers are indexed by a geohash-4 cell of their duty base (`dutyArea = CELL#<geohash>` on `byAreaDuty`); a wave reads the cells covering its circle. Only volunteers a manager made delivery partners (`UserRecord.deliveryPartner`) are offered HELP deliveries. A volunteer may reject an offer (`POST /incidents/{id}/decline`); the next nearest is asked in the same transaction.
- **§6.7, live tracking.** After pick-up, the holder's app sends its position every ~15 s (`PUT /incidents/{id}/tracking`, stored as `LIVE#<userId>` under the incident, rounded to ~11 m, latest only). The reporter, the area manager and the holder read it with an ETA (`GET …/tracking`). Both routes live in the location function; the destination is returned only to the reporter (their own spot).
- **New external service: Exotel masked calls.** `IncidentContactFunction` serves `GET /incidents/{id}/contact` and `POST /incidents/{id}/call`. A call goes through Exotel `Calls/connect` with FrostLink's ExoPhone as the caller ID, so the customer and the partner never see each other's real number. The numbers are read from Cognito (`AdminGetUser`) only to place the call. Exotel settings are SSM parameters `/frostlink/<stage>/exotel-*`, added by a human; without them calling reports `CALLING_NOT_SET_UP`.

---

## 7. API

Same routes as the requirements, plus `GET /reports/{id}` (intake result), `GET /incidents/{id}/access-log` (manager, `TRU-5`), and the notify stack's `POST /live/ticket` and `GET /inbox`. Conventions:

- Every `POST`/`PUT` takes an `Idempotency-Key` header; `withApi` replays a successful response for the same user, key and request for 1 h (`QUA-2`). Routes that must run on every call (`POST /live/ticket`) set `idempotent: false`.
- Errors: `400 {field, message}`, `403 {reason}`, `409 {state, version}`, `429` for `REP-7`.
- CORS allows only the Amplify domain (and `localhost` in `dev`).
- Handlers are grouped into Lambda functions by **permission set**, not one per route, so each role is minimal and cold starts are few:

| Function | Routes / trigger | Can touch |
| --- | --- | --- |
| `api` | profile, reports, lists, accept/start/check-in/release/finish/confirm/complaint/cancel, photo-links | Users, Incidents, Events, Intake, Idempotency, S3 put-links, Step Functions start, Scheduler create. **Not** SecureLocations or AccessLog |
| `intake` | `POST /reports` | Intake, Users (`openReports` counter: `< 3` unless disaster, `REP-7`; lowered when an incident reaches a final state), Idempotency, **SecureLocations (put only)** |
| `location` | `GET /incidents/{id}/location`, access-log read | Users, Incidents (read), **SecureLocations (read)**, AccessLog, S3 get-links for help photos |
| `scene` | `POST /incidents/{id}/scene-reports` | Users (read), Incidents, Events, **SecureLocations (read)** |
| `manager` / `admin` | `/manager/*`, `/admin/*` | Users, Incidents, Events, Step Functions, Scheduler |
| `dedupWorker` | SQS FIFO | Intake, Incidents, Events, **SecureLocations (read + put the `INC#` point)**, Bedrock InvokeModel, Scheduler create |
| `workflowTasks` | Step Functions tasks | Users, Incidents, Events |
| `deadline` | Scheduler | Incidents, Events, Users; `purge` also SecureLocations delete + S3 delete |
| notify: `ticket`, `inbox`, `wsConnect`, `wsDisconnect`, `wsDefault`, `notifier` | notify stack | Inbox, Connections, `execute-api:ManageConnections` |

---

## 8. Security

| Threat | Control |
| --- | --- |
| Stale role in a token | JWT proves identity only; role, level, suspension and approval are read from `Users` on **every** request (`MAN-4`, `TRU-4`) |
| Location leak through a list endpoint | List/detail handlers have **no IAM permission** on `SecureLocations`; they could not leak it even with a bug |
| Accept by applicant / suspended user | Conditions inside the accept transaction (`TRU-1`, §6.4) |
| Manager approving themselves | `approverId ≠ volunteerId` and approver is manager of that area (`TRU-2`) |
| Photo abuse | Presigned POST size/type limits; private bucket; Block Public Access; 5-min GET links |
| Spam reports | 3 open reports per account (`REP-7`); Cognito OTP throttling; API Gateway stage throttling (burst 50, rate 20/s). No WAF on HTTP API — acceptable for a pilot |
| Lost keys | No IAM users; GitHub deploys via OIDC role |
| Data at rest | DynamoDB and S3 encrypted by default; PITR on Incidents and Users |

---

## 9. User interface

Mobile-first, 360 px wide (`QUA-1`), text contrast WCAG AA, every status shown as **icon + word + colour** (`QUA-3`), all text in `locales/en.json` (`QUA-4`), times in IST (`QUA-5`). A yellow **DEMO MODE — timers ÷ 60** banner whenever `TIME_SCALE ≠ 1`.

| Screen | Primary action | Key details |
| --- | --- | --- |
| Sign-in | Send code → enter code | 8 boxes (Cognito's passwordless email codes are 8 digits; not configurable), resend countdown, same text for new and known emails |
| Report | Submit | Step 1 pick type (3 big cards). Disaster or "hurt/trapped" → red **Call 112** button first. Location: GPS or drag pin, plus landmark. Draft saved to IndexedDB on every change |
| Incident status | Confirm / Not received | Timeline in plain words ("Ravi didn't start in 15 min, so we offered it to the next volunteer"); volunteer card with first name, photo, approving group (`TRU-7`); ETA; "Something is wrong" |
| Volunteer home | Go on duty | Offers list (category, rough distance, places left), duty timer, travel limit |
| Active job | Start → I'm here → Report from scene → Finish | One button per step; check-in prompt as a full-width banner |
| Volunteer application | Submit | Name, photo, college/org, area, help offered, 18+ checkbox, safety rules |
| Manager queue | Act | Sorted cards with reason, one tap to release/verify/reassign/close; reason field required |

Inbox: a bell in the header on every screen, with a slide-over panel.

Visual direction: a dark "winter night" base with one warm accent (amber) for every action and for lit windows. The full token system, type choices (Atkinson Hyperlegible Next for reading, Overpass for signage) and principles are in [apps/web/DESIGN.md](apps/web/DESIGN.md). The same palette carries into the Warm Street (P1), so the product looks like one thing. Large type (≥ 16 px body) and 48 px touch targets for cold fingers and gloves.

### 9.1 Warmth Missions (P1, after all 13 tests pass)

- **As built (20 Dec):** a separate single-table `Missions` table, because the Incidents table did not exist yet. Items: `MISSION#id/MISSION`, `MEMBER#<user>` and `PLEDGE#<ulid>` under it; `REQUEST#id/REQUEST` and `SUPPORT#<user>` for mission requests (MRQ, added 20 Dec); GSI `byArea`. Warmth Points (`MIS-5`) are not built. Full plan, API and decisions: [docs/plans/social-and-warmth-missions.md](docs/plans/social-and-warmth-missions.md).
- The web app became social on 20 Dec: a tab bar (Nearby, Missions, Help someone, Me) and a Nearby feed of missions and requests per area. The feed never shows help requests, locations or the people helped.
- Role places use the **same conditional-counter pattern** as incident places (`MIS-2`).
- Live Warm Street (`MIS-4`): **for now the mission page polls every 15 s.** Planned: the client sends `{"action":"watch","missionId":…}` on the open WebSocket. The notifier stores `WATCH#mission` items (TTL 2 h) and pushes `windowLit` to the watchers. These pushes are broadcast-only and have no inbox entries.
- The street is an SVG with one `<rect>` window per goal unit. Confirmed count = lit windows. A short CSS transition shows a window lighting up.

---

## 10. Repository layout

```
frostlink/
├─ apps/web/                  React PWA
├─ packages/shared/           Zod schemas, transition table, labels, geo utils (rounding, geohash, haversine)
├─ services/core/             template.yaml (SAM), src/handlers/*, statemachines/*.asl.json
├─ services/notify/           template.yaml (SAM), src/*
├─ scripts/seed.ts            admin, 2 managers, 6 volunteers, 1 reporter (test accounts only)
├─ scripts/scenarios/*.ts     the 13 tests from the requirements, run against the deployed API
└─ README.md                  the writeup: problem, who it's for, architecture, AWS services, how to run
```

Tests sign in through a **separate test app client** (admin password auth) that exists only in the `dev` stage; the production client allows only email OTP.

---

## 11. Team of four and plan to Sunday midnight

### 11.1 Who owns what

Each person owns a **vertical slice** they can demo alone, plus some files nobody else edits. That avoids merge conflicts with four people pushing for two days.

| Person | Role | Owns (code) | Owns (AWS) | Requirement IDs | Also |
| --- | --- | --- | --- | --- | --- |
| **P1** (`Mokshgnaism`) | Platform, auth and trust | `services/core/template.yaml`, auth middleware, users/approvals/admin handlers, `scripts/seed.ts` | SAM stacks, Cognito + SES, IAM roles, GitHub OIDC CI, CloudWatch/X-Ray, SSM | `OTP-*`, `TRU-1/2/3/9`, `MAN-4`, `VOL-1/2`, `SAF-*` review | Deploys every merge; reviews every IAM change; helps P4 with screens on Saturday evening |
| **P2** (`GouravSarraf`) | Incident engine | `transition()`, the "create incident from report" domain function (P3's `intake` calls it), accept/start/release/finish/confirm/complaint handlers, `location` + `scene` functions, both Step Functions ASL files, `deadline` Lambda | DynamoDB core tables, Step Functions, EventBridge Scheduler | `REP-*`, `MAT-*`, `DEL-*`, `TRU-4/5/6/8`, `SCN-*`, lifecycle table | Owns the "keeps looking" demo scene (test 3) |
| **P3** (`MAHIREDDY87`) | Events, notifications and duplicates | `services/notify/*`, `intake` + `dedupWorker`, Pipes, manager queue + verification handlers, `scripts/scenarios/*` | EventBridge bus/archive/Pipes, SQS (FIFO + DLQ), WebSocket API, Bedrock | `NOT-*`, `DUP-*`, `VER-*`, `MAN-1/2/3`, `STA-1` | Owns the 13 scenario tests and test 7 (fire dedup) |
| **P4** Burada Harsha ([@Harsha-Burada](https://github.com/Harsha-Burada)) | Frontend and demo | `apps/web/*`, `locales/en.json`, design tokens | Amplify Hosting | `QUA-*`, `STA-2`, `TRU-7`, all 7 screens | Owns the video edit and the README screenshots |

**Shared, changed only by pull request with one review:** `packages/shared` (Zod schemas, transition table, labels, geo utils). P2 writes the first version on Friday evening, so P4 can build every screen against typed mock data from hour one.

### 11.2 Timeline

Times are IST.

| When | P1 Platform | P2 Engine | P3 Events + dedup | P4 Frontend |
| --- | --- | --- | --- | --- |
| **Fri 18 eve** | Repo, SAM skeleton, deploy pipeline, Cognito + SES, **request SES production access** | `packages/shared`: schemas, transition table, API types. Core tables | Notify stack skeleton: WebSocket connect/ticket, Inbox, Connections | App shell, routing, design tokens, i18n, sign-in screen against Cognito |
| **Sat 19 am** | Users, applications, approval/suspend, admin endpoints; auth middleware with fresh DB reads | `createIncidentFromReport()` domain function (P3 wires it into `intake`; no dedup yet), accept/release transactions, location four checks + access log | Events stream → Pipe → bus → SQS → notifier → inbox + push; client reconnect logic hand-off to P4 | Report form (3 types, GPS/pin, 112 button, drafts), volunteer home, offers list |
| **Sat 19 pm** | Seed script, test app client, X-Ray + dashboard; **then joins P4**: application screen | Search + Place workflows, Scheduler deadlines, `TIME_SCALE` demo mode → **test 3 passes** | Manager queue GSI + endpoints, verification labels, scene-report "worse" priority | Active job flow, status page + timeline, inbox panel + WebSocket client |
| **Sat 19 night** | Manager queue screen (with P4's components); IAM least-privilege pass | Scene reports, finish/confirm, complaint (`TRU-8`), sensitive release rules | Intake → FIFO → dedupWorker → Bedrock; replace P2's direct create → **test 7 passes** | Polish at 360 px, contrast, demo-mode banner |
| **Sun 20 am** | Alarms, README architecture section, AWS-icon diagram | Road blocks; bug fixes from the tests | Run all 13 scenario tests on the deployed stack; file bugs | Bug fixes; set up 3 Chrome profiles for filming |
| **Sun 20 12:00** | **Integration checkpoint: all 13 tests green, or start cutting (§11.3)** | | | |
| **Sun 20 14:00** | **Feature freeze** — only bug fixes after this | | | |
| Sun 20 14–18 | Narration script + AWS console shots (Step Functions graph, X-Ray map) | Plays volunteers A and B in recordings | Runs `demo-driver.ts`; checks every scene against the tests | Records screens; edits the video to ≤ 3:00 |
| Sun 20 18–21 | README final read; submission form | Final deploy tag | Re-run tests on the tagged deploy | Upload video |
| **Sun 20 21:00** | **Submit** (3 h buffer before the form closes) | | | |

**Daily syncs:** 15 minutes at 09:00, 15:00 and 22:00. At each one, every person shows something working on the **deployed** stack, not on their laptop.

**Hand-off points that block someone else:** the shared schemas (P2 → everyone, Fri 22:00), the Events item shape (P2 → P3, Sat 10:00), the WebSocket message format (P3 → P4, Sat 13:00) and the test app client (P1 → P3, Sat 16:00).

### 11.3 Cut line

If the 12:00 checkpoint fails, cut from the bottom: Collect mission → alerts near home (`HOM-*`) → road blocks → duplicate joining (P3 keeps P2's direct create) → disaster verification. **Never cut:** approval, places, reassignment, location checks, inbox.

---

## 12. Demo video (≤ 3:00)

| Time | Scene | Shows |
| --- | --- | --- |
| 0:00–0:20 | Problem: cold night, a family without blankets, a report that nobody answers | Idea and impact |
| 0:20–0:45 | Test 1: an applicant tries to accept → refused; manager approves after meeting | Trust model |
| 0:45–1:40 | Test 3: report → A accepts and vanishes → **Step Functions graph** times out → B gets the offer → on-scene → reporter confirms | The core promise |
| 1:40–2:25 | Test 7: three people report one fire → 1 incident, 3 reports, Unverified → scene report → manager verifies | Dedup + verification |
| 2:25–2:50 | Architecture diagram + X-Ray service map; "stop the notifier, it still works" | Built on AWS |
| 2:50–3:00 | What's next: Warmth Missions | Close |

Demo mode on; only test accounts and invented incidents.

**How to film it with one laptop:** open three Chrome profiles in device mode at 390 px wide, side by side: reporter, volunteer A/B and manager. Sign each in once before recording; refresh tokens last 30 days. Record each scene separately and cut them together. A `scripts/demo-driver.ts` can play the "other volunteers" through the test client, so one person can record test 7 alone.

**Writeup:** `README.md` has the problem, who it is for, a screenshot strip, an architecture diagram drawn with the official AWS icons (redrawn from §4.1), the AWS services table (§3), how to deploy (`sam deploy` ×2 + Amplify), and the 13 tests with their results.

---

## 13. Cost

Everything is serverless with no idle cost. Expected hackathon spend is well under **$5**: Cognito Essentials is free up to 10,000 MAU; Step Functions ≈ $0.025 per 1,000 transitions; Titan V2 ≈ $0.00002 per 1,000 tokens; DynamoDB and Lambda stay inside the free tier. The new-account $200 credit covers it many times over.

---

## 14. Risks

| Risk | Mitigation |
| --- | --- |
| SES production access not granted by Sunday | Verified tester addresses (sandbox allows 200/day) |
| Bedrock model not in ap-south-1 | `BEDROCK_REGION` fallback (§3.3); `DUP-5` fallback works without it |
| Titan thresholds wrong for Hindi/Hinglish | 30-pair test set before relying on 0.80/0.55 |
| Scope | Cut line in §11; P1 and P2 are not started until all 13 tests pass |
| WebSocket closes after 2 h / 10 min idle | Heartbeat + reconnect + inbox fetch |
| Step Functions or Scheduler misconfigured late on Saturday | Every timer handler is idempotent and conditional; a manual "tick" admin endpoint can run the same handlers during debugging |

---

## 15. Decisions the team must confirm

These are points where the requirements are silent or contradict themselves. The design takes the stated default so work can continue.

| # | Question | Default taken |
| --- | --- | --- |
| 1 | The level table says sensitive incidents are for Trusted volunteers; `TRU-6` says two people, **one** Trusted | Follow `TRU-6`; the last place is kept for a Trusted volunteer (§6.4) |
| 2 | What are the "four checks"? The diagram text is not in the markdown | Account · place · incident state · sensitive release (§6.7) |
| 3 | `SAF-8` forbids tracking, but waves need a volunteer position | Duty base set once when going on duty, deleted after (§5.4) |
| 4 | `MAT-2` "nearest 5 first": are the rest offered later in the same wave? | No; each wave offers the next nearest 5 not yet offered |
| 5 | Does a partly filled incident escalate at 30 min? | No; only when nobody holds a place (§6.3) |
| 6 | Volunteers see open help requests "in approved area". Does a volunteer with no `dutyBase` see them? | Yes, in the list (rounded); offers need duty |

---

## 16. Review log

| Round | Main problems found | Fix |
| --- | --- | --- |
| v1 → v2 | Exact location stored next to public data. Unused services (Comprehend "urgency" was an AI decision about who gets help; WAF, Translate). No rule for timer races. No design for single deadlines. Async duplicate check with no way to ask the reporter. A GSI could miss a just-created incident. No UI, video, plan, cost or WebSocket auth | Tables split by who may read them, with IAM isolation. Services cut to those that remove code. "Database is truth, timers only ask". EventBridge Scheduler for deadlines. Consistent-read cell index. Ticket-based WebSocket. §9–§13 added |
| v2 → v3 | Volunteer position needed but tracking is forbidden. Contradiction between level table and `TRU-6`. Sign-in trap with Cognito's existence-error setting. Undefined multi-place state. Unverified-disaster cap and `TRU-8` flow missing. Function permissions not listed. Missions over WebSocket. Overcounted services | Duty base (§5.4), accept rule, pre-sign-up trigger, state rule, permissions table, §9.1, §15 |
| v3 → v4 | Two Search workflows could run at once after a reopen. Released volunteers could never re-accept. `REP-7` had no counter. Dedup worker lacked write permission. Three internal inconsistencies | Episode guard, attempt IDs, `openReports` counter, permission and text fixes |

A fifth review found only wording-level issues.

As built (20 Dec, Mahi_agent): building the incident loop changed four mechanisms, recorded in §6.13 (one version guard per change, one timer state machine, the queue computed in the domain, the location release on META).
