# FrostLink coding guidelines

These rules apply to every line in this repo: frontend, backend, scripts and infrastructure. They exist so four people can write code over two days that reads as if one person wrote it.

When a rule here conflicts with the [design document](FrostLink%20design%20document.md), the design document wins. Fix whichever one is wrong in the same pull request.

---

## 1. Principles

1. **Working beats clever.** The judges reward a feature that runs. Choose the simplest code that meets the requirement ID you are working on.
2. **Write it once.** If logic exists in two places, it will disagree by Sunday. Shared logic lives in `packages/shared` (§3).
3. **The database is the source of truth.** Every state change is a conditional write that goes through one function (`transition()`, design §6.1).
4. **Privacy by construction.** Code that does not need an exact location must not be *able* to read one (design §8).
5. **SOLID where it pays.** Apply the rules in §2 at module boundaries. Don't create an interface for a single helper used in one file.

---

## 2. SOLID, applied to this project

| Principle | What it means here | Example |
| --- | --- | --- |
| **S** Single responsibility | A Lambda handler only parses input, calls one use case and formats the response. Business rules live in `domain/`, AWS calls in `adapters/`. A React component renders; data fetching lives in a hook | `handlers/accept-place.ts` is ~20 lines. `domain/places.ts` decides; `adapters/incident-repo.ts` writes |
| **O** Open/closed | Add behaviour by adding entries to tables, not by editing `if` chains | New report category = new entry in `CATEGORIES`. New deadline = new entry in the `DEADLINE_HANDLERS` map |
| **L** Liskov substitution | Every implementation of a port must honour its contract, including its errors | The in-memory `IncidentRepo` used in tests throws `ConflictError` exactly where the DynamoDB one does |
| **I** Interface segregation | Small ports per need, not one giant `Db` object | `PlaceStore`, `EventWriter`, `SecureLocationReader` are separate. Only the `location` function gets `SecureLocationReader` |
| **D** Dependency inversion | Domain code depends on interfaces; handlers wire real adapters in | `acceptPlace(deps, input)`, where `deps` holds the ports. Tests pass fakes, production passes DynamoDB adapters |

Interface segregation is also our security model. An adapter that is never wired into a function can't leak data, and IAM enforces the same boundary (design §7).

---

## 3. Reuse: where code lives

```
packages/shared/        Pure TypeScript. Runs in the browser AND in Lambda. No AWS SDK, no React.
  src/schemas/          Zod schemas for every API request/response and every Event
  src/domain/           Transition table, categories, labels, priorities, constants
  src/geo/              Rounding, geohash, haversine
  src/time/             TIME_SCALE handling, IST formatting
  src/errors/           Error codes shared by API and UI

packages/backend/       Shared by services/core AND services/notify. Node only.
  src/middleware/       withAuth, withErrors, withIdempotency (Powertools)
  src/adapters/         DynamoDB client factory, typed key builders, S3 link helper
  src/http/             ok(), created(), problem() response helpers

services/core/src/
  handlers/             One file per route or trigger. Thin
  domain/               Use cases: acceptPlace, expirePlace, verifyIncident …
  adapters/             Repos that implement the domain ports

services/notify/src/    Same layout as core

apps/web/src/
  api/                  One typed client built from shared schemas, plus TanStack Query hooks
  components/ui/        Design-system pieces: Button, Card, StatusBadge, Sheet …
  features/<name>/      Screens and feature components: report, incident, volunteer, manager, inbox
  hooks/                Cross-feature hooks: useLiveConnection, useDraft, useCountdown
  locales/en.json       Every user-visible string
```

### Dependency rules (enforced by ESLint `import/no-restricted-paths`)

```
apps/web         → packages/shared
services/*       → packages/backend → packages/shared
handlers         → domain → (ports only)
adapters         → domain ports, packages/backend
domain           ✗ must not import adapters, AWS SDK, or handlers
packages/shared  ✗ must not import anything in this repo
services/notify  ✗ must not import services/core (they talk only through events)
```

### Reuse rules

- **One schema, two users.** A request schema in `packages/shared/src/schemas` validates the form in the web app *and* the body in the Lambda. Never write a second validation.
- **One transition table.** The server uses it to allow transitions. The UI uses it to decide which buttons to show.
- **One error code list.** The API returns `{ code: 'PLACES_FULL' }`; the UI looks up `errors.PLACES_FULL` in `en.json`.
- **Rule of three:** copy once if you must; on the third copy, extract to `shared` or `backend`.
- Don't add a dependency for something under 20 lines of code. Ask before adding any new runtime dependency.

---

## 4. Naming

| Thing | Style | Example |
| --- | --- | --- |
| Variables, functions, methods | `camelCase` | `placesTaken`, `acceptPlace()` |
| Booleans | `camelCase` with `is`/`has`/`can`/`should` | `isSensitive`, `hasTrustedVolunteer` |
| Types, interfaces, classes, enums, Zod schemas | `PascalCase` | `Incident`, `PlaceStore`, `ReportSchema` |
| React components and their files | `PascalCase` | `IncidentTimeline.tsx` |
| Other files and folders | `kebab-case` | `accept-place.ts`, `incident-repo.ts` |
| Hooks | `camelCase` starting with `use` | `useLiveConnection` |
| Module-level constants and config | `UPPER_SNAKE_CASE` | `MAX_OPEN_REPORTS = 3`, `SEARCH_WAVES_KM` |
| Environment variables | `UPPER_SNAKE_CASE` | `TABLE_INCIDENTS`, `TIME_SCALE`, `BEDROCK_REGION` |
| Incident states, labels, event types, error codes | `UPPER_SNAKE_CASE` string literals | `'AWAITING_CONFIRMATION'`, `'PLACE_TIMED_OUT'`, `'PLACES_FULL'` |
| DynamoDB key prefixes | `UPPER_SNAKE_CASE` + `#` | `INC#01J…`, `PLACE#<userId>`, `CELL#tsq4r` |
| DynamoDB attributes and JSON fields | `camelCase` | `onDutyUntil`, `roundedLocation` |
| URL paths | `kebab-case`, plural nouns | `/incidents/{id}/scene-reports` |
| Query params | `camelCase` | `?afterId=` |
| i18n keys | `camelCase` segments joined by dots | `report.callEmergency`, `errors.PLACES_FULL` |
| CloudFormation logical IDs, Step Functions state names | `PascalCase` | `IncidentsTable`, `OfferWave`, `CheckStarted` |
| AWS resource names | `kebab-case` with stage | `frostlink-dev-incidents` |
| SSM parameters | `/frostlink/<stage>/<kebab-name>` | `/frostlink/dev/time-scale` |
| Git branches | `feature/<what>` or `bugfix/<where>-<what>`, kebab-case, ≤ 40 chars (§11.1) | `feature/place-workflow`, `bugfix/auth-expired-code` |

**`snake_case` is not used in our code.** Keep it only where an outside system requires it, such as Cognito's `id_token` and `access_token`. Map those to `camelCase` at the boundary, inside the adapter.

**Names say what, not how:** `expireUnstartedPlace`, not `handleTimer2`. Use words from the requirements (incident, report, place, offer, manager queue) so code and documents match.

---

## 5. TypeScript rules

- `"strict": true`, plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- **No `any`.** Use `unknown` and narrow it with Zod. `// eslint-disable` needs a comment saying why.
- Derive types from schemas: `type Report = z.infer<typeof ReportSchema>`. Never hand-write a type that a schema already defines.
- **Use string-literal unions, not `enum`:** `const STATES = ['OPEN', …] as const; type State = typeof STATES[number]`.
- Discriminated unions for variants: `type ReportInput = HelpReport | RoadBlockReport | DisasterReport` with a `type` field.
- Prefer `readonly` and pure functions in `domain/` and `shared/`.
- Use named exports only; no default exports (except React lazy routes, if needed).
- Use `async`/`await`, never `.then()` chains. No floating promises: ESLint `no-floating-promises` is on.
- Store times as ISO-8601 UTC strings (`2026-12-19T15:30:00Z`). Format to IST only in the UI, via `shared/time`.
- Store distances in metres as numbers. Name units in identifiers when they aren't metres or ms: `travelKm`, `waitSeconds`.

---

## 6. Backend rules

### 6.1 Handler template

Every handler looks like this. If yours doesn't, it is doing too much.

```ts
// services/core/src/handlers/accept-place.ts
import { AcceptPlaceRequest } from '@frostlink/shared/schemas';
import { withApi } from '@frostlink/backend/middleware';
import { acceptPlace } from '../domain/places';
import { deps } from '../adapters/deps';

export const handler = withApi(
  { auth: 'APPROVED_VOLUNTEER', body: AcceptPlaceRequest, idempotent: true },
  async ({ user, body, params }) => {
    const place = await acceptPlace(deps, { incidentId: params.id, user, ...body });
    return { status: 200, body: place };
  },
);
```

`withApi` handles in one place: JWT claims → fresh user read (`TRU-4`), role check, Zod parsing, idempotency, structured logging, and mapping errors to HTTP.

### 6.2 Errors

- Domain code throws typed errors from `shared/errors`: `ValidationError` (400), `ForbiddenError` (403), `NotFoundError` (404), `ConflictError` (409, carries current state), `LimitError` (429).
- Only the `withApi` / `withErrors` middleware turns errors into HTTP responses. Handlers never build error responses themselves.
- A failed DynamoDB condition becomes `ConflictError` in the adapter. Domain code never sees `TransactionCanceledException`.
- Never swallow an error silently. If you catch it, log it with context or rethrow it.

### 6.3 Data access

- **Every state change goes through `transition()`.** Its transaction also writes the Event. No exceptions.
- Every write that depends on current state has a `ConditionExpression`.
- Every timer, schedule and queue handler is **idempotent**: re-running it with the same input changes nothing.
- Build keys with the helpers in `packages/backend/src/adapters/keys.ts` (`incidentKey(id)`, `placeKey(userId)`). Never concatenate `'INC#' + id` inline.
- Use `ConsistentRead: true` for permission checks and the dedup cell index.
- Read `SecureLocations` only through `SecureLocationReader`. It is wired only into `location`, `scene` and `dedupWorker`.

### 6.4 Lambda

- One function per **permission set** (design §7). Add routes to an existing function before you create a new one.
- Create SDK clients **outside** the handler, so warm invocations reuse them.
- No secrets in code or env files. Config comes from SSM via Powertools Parameters, cached.
- Log with Powertools Logger only (`logger.info('place accepted', { incidentId })`). No `console.log` in committed code.
- **Never log** exact coordinates, names, emails, photos or ticket values.

### 6.5 Infrastructure (SAM)

- Each function's IAM policy lists exact tables and actions. No `*` on resources.
- Every queue has a DLQ. Every DLQ has an alarm.
- Every table has `PointInTimeRecovery` on (except `Idempotency`), and a TTL attribute named `expiresAt` where it needs one.
- The stage (`dev`/`prod`) is a template parameter. No hard-coded account IDs or ARNs.

---

## 7. Frontend rules

### 7.1 Components

- Components are function components with typed props: `interface IncidentCardProps { … }`.
- **Split by responsibility:** `features/incident/IncidentPage.tsx` (wires data), `IncidentTimeline.tsx` (renders), `useIncident.ts` (fetches). A component over ~150 lines usually does two jobs.
- **Build from `components/ui`** before writing new markup. A second button style needs a new `Button` variant, not a new component.
- Pass data down, raise events up (`onAccept`). No component reads global state it doesn't need.

### 7.2 Data and state

- **Server data lives in TanStack Query.** No copying it into `useState` or a global store.
- Query keys come from one factory: `queryKeys.incident(id)`, `queryKeys.managerQueue()`.
- After a mutation, invalidate the matching keys. On a 409, show the message from `en.json` and refetch.
- Local UI state uses `useState`/`useReducer`. Don't add Redux or Zustand unless the team agrees.
- Forms use React Hook Form + `zodResolver(SharedSchema)`, so the form and the API run the same check (`REP-2`).
- Drafts are saved to IndexedDB through `useDraft(key)` (`QUA-2`).

### 7.3 UI rules from the requirements

- **No hard-coded user-visible text:** everything goes through `t('…')` and `en.json` (`QUA-4`).
- Status is always **icon + text + colour**, never colour alone. Use the `StatusBadge` component (`QUA-3`).
- Design at **360 px** first. Touch targets are at least 48 px, body text at least 16 px.
- Times are shown in IST through `formatIst()`. Distances are shown rounded ("about 2 km").
- Never show an exact location, name or photo unless the API returned it. Never compute it or cache it in `localStorage`.

### 7.4 Styling

- Use Tailwind utility classes. Use design tokens (colours, spacing, radii) from `tailwind.config.ts`; no raw hex values in components.
- Repeated class groups become a component or a `cva` variant, not a copied string.

---

## 8. Testing

| Level | Tool | What | Where |
| --- | --- | --- | --- |
| Unit | Vitest | Domain rules, transition table, scoring, geo, schemas | Next to the file: `places.test.ts` |
| Domain with fakes | Vitest | Use cases against in-memory ports (proves Liskov substitution) | `services/*/src/domain/*.test.ts` |
| Scenario | `tsx` scripts | The 13 tests from the requirements, against the **deployed** stack | `scripts/scenarios/NN-name.ts` |
| UI | Vitest + Testing Library | Forms, critical buttons, accessibility roles | `apps/web/src/**/*.test.tsx` |

- Name each test after the requirement it proves: `it('MAT-3: five accepts on three places, exactly three succeed')`.
- A requirement is done only when its "Done when" test passes on the deployed app.
- Fix a bug by writing a failing test first.

---

## 9. Formatting and linting

- **Prettier:** 2 spaces, single quotes, semicolons, trailing commas, 100-character lines.
- **ESLint:** `typescript-eslint` strict, `react-hooks`, `import` (with the path rules in §3), `jsx-a11y`.
- A pre-commit hook (`lint-staged`) runs Prettier and ESLint on changed files.
- CI fails on lint errors, type errors and failing unit tests.

---

## 10. Comments and documentation

- Code says *what*; comments say *why*. `// Snap to grid, never jitter: jitter can be averaged back (SAF-3)` is a good comment. `// increment counter` is not.
- Reference requirement IDs in comments where a rule comes from the requirements.
- Every exported domain function gets a one-line JSDoc.
- If you change a flow, update the matching section of the design document in the same pull request.

---

## 11. Git workflow

- `main` is always deployable. Never push work directly to it: use a branch and a pull request. Keep pull requests small (under ~400 changed lines).

### 11.1 Branch names

A branch name is `<type>/<topic>`. Pick the type that says what kind of change it is:

| Type | Use it for | Topic | Good | Bad |
| --- | --- | --- | --- | --- |
| `feature/` | Something a user or another section can use | What it adds, 1–5 words | `feature/cognito-email-otp`, `feature/place-workflow`, `feature/manager-queue-screen` | `feature`, `feature/new`, `feature/updates` |
| `bugfix/` | Fixing wrong behaviour | `<where>-<what>`, 2–5 words | `bugfix/auth-expired-code`, `bugfix/places-double-release`, `bugfix/web-draft-lost` | `bug-fix`, `bugfix/fix`, `bugfix/issue-12` |
| `infra/` | Repo setup, tooling, CI/CD, AWS resources with no user-facing behaviour | What is set up, 1–5 words | `infra/monorepo-skeleton`, `infra/deploy-pipeline`, `infra/dynamodb-tables` | `infra/setup`, `infra/stuff` |
| `docs/` | Documentation only | What is documented, 1–5 words | `docs/p2-incident-api`, `docs/demo-script` | `docs/update` |
| `refactor/` | Restructuring with no behaviour change | What is restructured, 1–5 words | `refactor/shared-geo-utils` | `refactor/cleanup` |
| `test/` | Tests only | What is tested, 1–5 words | `test/scenario-no-show` | `test/tests` |

Rules:

- Use lowercase letters, digits and hyphens only, with **at most 40 characters**. Words are separated by single hyphens.
- **The topic names the thing**, not the activity: `feature/inbox-panel`, not `feature/working-on-inbox`.
- No other types. If none fits, the change probably does two things: split it.
- **`<where>`** (the first word of a bug fix) is one of: `auth`, `me`, `volunteers`, `admin`, `areas`, `infra`, `ci`, `shared`, `reports`, `dedup`, `incidents`, `places`, `location`, `scene`, `workflows`, `timers`, `queue`, `notify`, `inbox`, `ws`, `photos`, `web`, `docs`.
- A topic made only of generic words is refused: `fix`, `bug`, `update`, `changes`, `misc`, `wip`, `test`, `temp`, `stuff`, `work`, `new`, `final`, `setup`, `cleanup`, and the type names themselves.
- Don't put people's names or ticket numbers in a branch name. The pull request shows who and why.
- One branch, one purpose. If you find an unrelated bug, open a separate `bugfix/…` branch.

The **Branch and PR rules** workflow (`.github/workflows/branch-and-pr-rules.yml`) checks the name and the description of every pull request.

### 11.2 Pull request description

Every pull request uses the template in `.github/pull_request_template.md`. Two sections are required, and CI fails if either is empty:

- **What was solved:** the problem or feature in plain words, one to three sentences.
- **How:** the approach: main files, key decisions, anything a reviewer might find surprising.

**Requirement IDs** and **Tests** are expected for code changes.

### 11.3 Commits
- **Conventional Commits:** `feat(places): return one place on release (MAT-4)`, `fix(web): keep draft when GPS denied`, `docs: …`, `test: …`, `chore: …`.
- Every pull request has at least one reviewer. Changes to `packages/shared`, IAM policies or `transition()` need review from their owner (design §11.1).
- Never commit `.env` files, AWS keys or real people's data. Use only test accounts and invented incidents.
- Squash-merge into `main`.

---

## 12. Pull request checklist

- [ ] Uses existing shared schemas, helpers and UI components; nothing duplicated
- [ ] Names follow §4
- [ ] Handler is thin; rules are in `domain/`
- [ ] State changes go through `transition()`; writes are conditional; handlers are idempotent
- [ ] No exact location, name or email in logs, notifications or unrelated responses
- [ ] User-visible text is in `en.json`; status uses icon + text
- [ ] Tests named with requirement IDs pass; scenario test updated if behaviour changed
- [ ] IAM policy is still least-privilege
- [ ] Design document updated if a flow changed
