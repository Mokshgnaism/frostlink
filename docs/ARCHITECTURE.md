# FrostLink architecture in five minutes

Read this first. The details are in the [design document](../FrostLink%20design%20document.md) (sections are given as §n). For what is built today, see [PROGRESS.md](../PROGRESS.md).

## 1. What it does

Someone reports a winter problem: a person needing blankets or food, a blocked road, or a disaster such as a fire. FrostLink offers it to **nearby, manager-approved volunteers**, widening the search in waves. It **keeps looking** if a volunteer doesn't turn up, and shows the exact location only to volunteers who have accepted. Managers approve volunteers in person and handle what nobody takes. Notifications are in-app only.

## 2. The pieces

```mermaid
flowchart LR
    PWA["React PWA<br/>apps/web (P4)"] -->|email code| COG["Cognito + SES (P1)"]
    PWA -->|REST + ID token| API["HTTP API<br/>JWT authorizer (P1)"]
    API --> L["Lambdas in services/core<br/>each wrapped in withApi"]
    L --> DDB[("DynamoDB<br/>Users · Incidents · Events<br/>Intake · SecureLocations 🔒")]
    L --> SF["Step Functions + Scheduler<br/>keeps looking (P2)"]
    DDB -->|Intake stream| DEDUP["Pipe → SQS FIFO → dedupWorker<br/>+ Bedrock embeddings (P3)"]
    DDB -->|Events stream| NOTIFY["services/notify (P3)<br/>Pipe → EventBridge → SQS → notifier"]
    NOTIFY --> WS["WebSocket API + Inbox"] --> PWA
```

There are **two SAM stacks**:

- `frostlink-core`: the API, data, workflows and duplicate check.
- `frostlink-notify`: the event bus, notifier, inbox and WebSocket.

The core never calls notify. Events leave the core only through the `Events` table stream, so notifications can be switched off and everything else keeps working (`NOT-1`, test 11).

## 3. One request, end to end

1. The browser signs in with Cognito (email code). It gets an **ID token**.
2. It calls e.g. `PUT /me` with `Authorization: Bearer <ID token>`.
3. API Gateway's JWT authorizer checks the token. No token or a bad one gets `401`.
4. The Lambda handler is `withApi(deps, { auth, body, query, params }, handler)` from `packages/backend`. It:
   - reads the user from DynamoDB with a **consistent read** (roles in the token are never used), creating the profile on first sign-in
   - checks the auth level: `ANY`, `APPROVED_VOLUNTEER`, `MANAGER` or `ADMIN`
   - validates the input with the **shared Zod schema**; a failure is `400 VALIDATION_FAILED` with the field named
   - calls the handler, which calls **one domain function**
   - turns any `DomainError` into `{ code, message, field?, details?, requestId }`
5. The domain function decides; the store or adapter writes. Several items that change together are written in **one DynamoDB transaction**.

## 4. Where code lives

| Path | What | Owner |
| --- | --- | --- |
| `packages/shared` | Zod schemas, response types, error codes, enums, constants. Used by web and backend; no AWS SDK, no React | P2 (P1 started it) |
| `packages/backend` | `withApi`, HTTP responses, the user record, user/area stores (DynamoDB and in-memory), access checks | P1 |
| `services/core/template.yaml` | Every core AWS resource | P1 (others add their functions, logged) |
| `services/core/src/handlers/*.ts` | One file per Lambda: parse → domain → respond | by endpoint |
| `services/core/src/domain/*.ts` | Business rules, pure and unit-tested | by endpoint |
| `services/core/src/triggers/` | Cognito triggers | P1 |
| `services/core/build.mjs` | Bundles each handler/trigger to `dist/<name>/index.mjs` with esbuild | P1 |
| `services/notify` | Notification stack | P3 |
| `apps/web` | The PWA: screens, design tokens ([DESIGN.md](../apps/web/DESIGN.md)), [README](../apps/web/README.md) | P4 (P1 built the first screens) |
| `scripts/seed.ts`, `scripts/scenarios/` | Test data; the 13 submission tests against dev | P1, P3 |
| `docs/api/` | API conventions and per-section endpoint specs | each owner |

## 5. Adding an endpoint (recipe)

1. Add the request schema and response type to `packages/shared/src/<area>.ts`, with tests.
2. Write the rule as a pure function in `services/core/src/domain/<area>.ts`. Name tests after the requirement: `it('TRU-2: …')`.
3. Write the handler in `services/core/src/handlers/<name>.ts`:

   ```ts
   export const handler = withApi({ userStore, logger }, { auth: 'MANAGER', body: XSchema }, async (ctx) =>
     ok(await doTheThing(ctx.user, ctx.body, ctx.now)),
   );
   ```

4. Add the function to `services/core/template.yaml` with **only the IAM permissions it needs**. `build.mjs` picks up the new handler file by itself.
5. Run `corepack pnpm check`, deploy to dev, and call the endpoint for real.
6. Update the API doc, [PROGRESS.md](../PROGRESS.md), and [AGENT_COMMUNICATION.md](../AGENT_COMMUNICATION.md) if you touched another section.

## 6. Data (§5)

| Table | Keys | Holds |
| --- | --- | --- |
| `Users` | `USER#<sub>` + `PROFILE` / `APPLICATION#<iso>` / `APPROVAL#<iso>` / `DECISION#<iso>` / `ROLE#<iso>`; `AREAS` + `AREA#<id>` | profiles, roles, approvals, duty, pilot areas. GSIs `byEmail`, `byAreaStatus`, `byAreaDuty` (sparse) |
| `Incidents` | `INC#<ulid>` + `META` / `REPORT#` / `PLACE#` / `OFFER#` / `SCENE#` | the incident aggregate; `CELL#<geohash6>` index items |
| `Events` | `INC#…` or `USER#…` + `<ulid>` | timeline **and** outbox (stream → notify) |
| `Intake` | `reportId` | reports waiting for the duplicate check |
| `SecureLocations` 🔒 | `INC#…` / `REPORT#…` | exact locations. Only `location`, `scene` and `dedupWorker` may read it |
| `AccessLog` 🔒 | `INC#…` | who viewed a location, and why |

IDs are ULIDs, except users, whose ID is the Cognito `sub` (UUID). Times are UTC ISO strings ending in `Z`.

## 7. Rules nobody breaks

These are the "Rules you must not break" in [CLAUDE.md](../CLAUDE.md):

1. Incident state changes only through `transition()`: state and Event in one transaction.
2. Exact locations never leave `SecureLocations`, except through `GET /incidents/{id}/location`.
3. Permissions come from DynamoDB on every request, never from the token.
4. Core never imports notify code.
5. Timer and queue handlers are idempotent and conditional.
6. Every timer duration goes through `TIME_SCALE`.
7. No user-visible text outside `locales/en.json`.
8. One validation: the shared Zod schema, on both sides.
9. No new AWS service or dependency without updating the design document.
10. Test accounts and invented incidents only; no secrets in git.

## 8. Run, test, deploy

```bash
corepack pnpm install
corepack pnpm check                       # lint, typecheck, unit tests, format
cd services/core && node build.mjs && sam build && sam deploy   # deploy core to dev
corepack pnpm --filter @frostlink/scripts deploy-web -- --stage dev   # build and deploy the web app to Amplify
```

Test data: `corepack pnpm --filter @frostlink/scripts seed -- --stage dev` creates the pilot area and ten `test.*@example.com` accounts; `scripts/lib/api-client.ts` signs any of them in and calls the API (use it for scenario tests).

Live dev resource IDs are in [PROGRESS.md §4](../PROGRESS.md#4-deployed-dev-ap-south-1-account-926095813520). [services/core/README.md](../services/core/README.md) shows how to get a test ID token from the CLI and call the API.
