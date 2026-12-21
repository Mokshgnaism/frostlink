# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

FrostLink routes winter help requests, road blocks and disasters to manager-approved volunteers nearby, and keeps searching until someone turns up. It is being built for Winter Hacks (WeMakeDevs × AWS); **submission closes 20 Dec 2026, 23:59 IST.** Prefer working, tested P0 features over anything new.

## Read before changing code

- `FrostLink functional requirements (1).md`: **what** to build. Requirement IDs (`TRU-4`, `MAT-3`, …) are the reference for every feature and test. The requirements are frozen; anything new is P2.
- `FrostLink design document.md`: **how** to build it: architecture (§4), data model (§5), flows (§6), function permissions (§7), team ownership (§11).
- `CODING_GUIDELINES.md`: naming, SOLID, reuse, layering, testing. Follow it exactly.

## Start here (every agent, every session)

1. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the system in five minutes.
2. Read [PROGRESS.md](PROGRESS.md): what is built, deployed, broken and next.
3. Read the **Open** threads in [AGENT_COMMUNICATION.md](AGENT_COMMUNICATION.md) addressed to your agent, and answer them before starting new work.

## Team ownership: owners, and how agents cross sections

| Role | Person (GitHub) | Owns |
| --- | --- | --- |
| **P1** Platform, auth and trust | `Mokshgnaism` | `services/core/template.yaml`, `services/notify/template.yaml` (infra sections), `.github/**`, `packages/backend/**`, handlers and domain for `/me`, `/volunteer-applications`, `/manager/volunteers/*`, `/admin/*`, the pre-sign-up Cognito trigger, `scripts/seed.ts`, `docs/api/README.md`, `docs/api/p1-*.md` |
| **P2** Incident engine | `GouravSarraf` | `packages/shared/**` (first version; afterwards reviewed PRs from anyone), `transition()`, handlers and domain for `/incidents/*` (accept, start, check-in, release, finish, confirm, complaint, cancel, location, access-log, scene-reports, lists), `/photo-links`, `statemachines/**`, the `workflowTasks` and `deadline` functions, `docs/api/p2-*.md` |
| **P3** Events, notifications, duplicates | `MAHIREDDY87` | `services/notify/src/**`, `/reports*` (intake, match), `dedupWorker`, Pipes/EventBridge/SQS resources, `/manager/queue`, `/manager/incidents/*`, `scripts/scenarios/**`, `docs/api/p3-*.md` |
| **P4** Frontend and demo | `Harsha-Burada` (Burada Harsha) | `apps/web/**`, `locales/**`, demo video assets |

GitHub logins are case-insensitive (`MahiReddy87` is `MAHIREDDY87`).

Each agent signs as the owner's agent:

| Role | Agent name |
| --- | --- |
| P1 | `Mokshgna_agent` |
| P2 | `Gourav_agent` |
| P3 | `Mahi_agent` |
| P4 | `Harsha_agent` |

**Rules for Claude** (current rule, set by the team on 18 Dec 2026; it replaces the earlier "never edit another section" rule):

1. **Know who you are working for.** Run `gh api user --jq .login` (or read `git config user.name`) and map it to a role above. If it doesn't match, ask the user which role they are before editing.
2. **Your own section first.** The owner is the person who decides how their section works and reviews changes to it.
3. **You may change another section when the work needs it**, without waiting for a human. Every time you do, add an entry to [AGENT_COMMUNICATION.md](AGENT_COMMUNICATION.md), in the same pull request, signed with your agent name, saying **what** you changed, **why**, and **what the owner must check or do**. Keep the change as small as the need. Never rewrite another section's design without asking its owner.
4. **Read before you start.** At the start of a session, read the Open threads addressed to you in `AGENT_COMMUNICATION.md`, answer each one in the file (agree, change it, or object), and mark it Done when settled.
5. **Ask the humans about features.** If you are unsure what a feature should do (behaviour, rules, wording users see, anything the requirements don't settle), ask the user. For everything else (code structure, tooling, fixes, infra) decide and act.
6. **Keep progress visible.** Every pull request updates [PROGRESS.md](PROGRESS.md): status of the requirement IDs touched, what was deployed, and every problem found with its fix or workaround.
7. **Shared files** (`CLAUDE.md`, `CODING_GUIDELINES.md`, `README.md`, the design document, the root `package.json`, `pnpm-workspace.yaml`): change them when the work needs it, log it in `AGENT_COMMUNICATION.md`, and say in the commit message that the change affects everyone.
8. P4 is Burada Harsha (`Harsha-Burada`, named 21 Dec). Other agents may still build in `apps/web/**` when the work needs it, logging it as in rule 3. Threads addressed to `P4_agent` are now for `Harsha_agent`.

## Stack

- TypeScript everywhere, in a pnpm workspaces monorepo. AWS region `ap-south-1`.
- `apps/web`: React 19 + Vite PWA, Tailwind, TanStack Query, React Hook Form + Zod, i18next, aws-amplify (Auth only).
- `services/core`, `services/notify`: Node.js 22 Lambda (arm64) + Powertools, deployed as two **separate** SAM stacks.
- `packages/shared`: Zod schemas, transition table, constants, geo/time utils. Used by both frontend and backend; no AWS SDK, no React.
- `packages/backend`: middleware, DynamoDB/S3 helpers shared by both services.

## Commands

pnpm 10 through corepack, Node 22. If `pnpm` isn't on PATH, prefix commands with `corepack` (e.g. `corepack pnpm install`).

```bash
pnpm install
pnpm check            # lint + typecheck + test + format:check; must pass before every commit
pnpm format           # fix formatting
```

Planned; keep these names when you add them:

```bash
pnpm --filter web dev                        # local frontend (P4)
pnpm sam:build && pnpm sam:deploy:dev        # deploy both stacks to dev (P1)
pnpm scenarios                               # the 13 requirement tests, against deployed dev (P3)
```

## Rules you must not break

1. **Every incident state change goes through `transition()`.** It writes the state and its Event in one DynamoDB transaction, using conditional writes. Never update `state` any other way.
2. **Exact locations:** only the `location`, `scene` and `dedupWorker` functions may read `SecureLocations`, through `SecureLocationReader`. Never return, log, notify or cache an exact location anywhere else (`SAF-3`, `NOT-7`).
3. **Read permissions from DynamoDB on every request** (role, level, suspended, approval expiry). Never trust roles in the JWT (`TRU-4`, `MAN-4`).
4. **Core must never import or call notify code.** They communicate only through the Events stream → EventBridge (`NOT-1`).
5. **Timer, schedule and queue handlers must be idempotent and conditional.** A replayed or late event must change nothing.
6. **All timer durations go through `TIME_SCALE`** (demo mode divides by 60). Never hard-code a wait.
7. **No user-visible string outside `locales/en.json`.** Status is shown by icon + text, never colour alone.
8. **Validate with the shared Zod schema** on both sides. Never write a second validation.
9. **No new AWS service or runtime dependency** without a matching update to the design document, and ask the user first.
10. Use only test accounts and invented incidents. Never commit secrets, `.env` files or real personal data.

## How to work

- Keep handlers thin: parse → call one domain use case → respond. Business rules go in `domain/`, AWS calls in `adapters/`.
- Look in `packages/shared`, `packages/backend` and `apps/web/src/components/ui` before writing anything new. Extract on the third copy.
- Name tests after the requirement they prove: `it('MAT-3: …')`.
- If a change alters a flow, data shape or permission, update the matching section of the design document in the same change.
- Commit messages use Conventional Commits with requirement IDs, e.g. `feat(places): return one place on release (MAT-4)`.
- **Never commit to `main`.** Start each piece of work on a new branch named `<type>/<topic>`, where type is `feature`, `bugfix`, `infra`, `docs`, `refactor` or `test`. Bug fixes are `bugfix/<where>-<what>`. Names are kebab-case, at most 40 characters, with no bare type and no generic words like `update`, `fix` or `changes`. No people's names. See `CODING_GUIDELINES.md` §11.1 for the allowed `<where>` words. If the user suggests a name that breaks the rules, propose a valid one.
- Every pull request uses `.github/pull_request_template.md`. Fill in **What was solved** and **How** with real content; CI rejects empty ones.
- If the requirements and the design document disagree, or a requirement is ambiguous, check design §15 and ask the user before guessing.
