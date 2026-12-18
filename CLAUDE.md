# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

FrostLink routes winter help requests, road blocks and disasters to manager-approved volunteers nearby, and keeps searching until someone turns up. It is being built for Winter Hacks (WeMakeDevs × AWS); **submission closes 20 Dec 2026, 23:59 IST.** Prefer working, tested P0 features over anything new.

## Read before changing code

- `FrostLink functional requirements (1).md`: **what** to build. Requirement IDs (`TRU-4`, `MAT-3`, …) are the reference for every feature and test. The requirements are frozen; anything new is P2.
- `FrostLink design document.md`: **how** to build it: architecture (§4), data model (§5), flows (§6), function permissions (§7), team ownership (§11).
- `CODING_GUIDELINES.md`: naming, SOLID, reuse, layering, testing. Follow it exactly.

## Stack

- TypeScript everywhere, in a pnpm workspaces monorepo. AWS region `ap-south-1`.
- `apps/web`: React 19 + Vite PWA, Tailwind, TanStack Query, React Hook Form + Zod, i18next, aws-amplify (Auth only).
- `services/core`, `services/notify`: Node.js 22 Lambda (arm64) + Powertools, deployed as two **separate** SAM stacks.
- `packages/shared`: Zod schemas, transition table, constants, geo/time utils. Used by both frontend and backend; no AWS SDK, no React.
- `packages/backend`: middleware, DynamoDB/S3 helpers shared by both services.

## Commands

The code doesn't exist yet. When you add these scripts, keep these names and update this section:

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test     # must pass before every commit
pnpm --filter web dev                        # local frontend
pnpm sam:build && pnpm sam:deploy:dev        # deploy both stacks to dev
pnpm scenarios                               # the 13 requirement tests, against deployed dev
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
- If the requirements and the design document disagree, or a requirement is ambiguous, check design §15 and ask the user before guessing.
