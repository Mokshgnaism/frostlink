# apps/web: the FrostLink PWA

React 19 + Vite + Tailwind 4, TanStack Query, React Router, React Hook Form, i18next, Amplify Auth (sign-in only), vite-plugin-pwa. **Read [DESIGN.md](DESIGN.md) before changing anything visual.**

Live (dev): **https://dev.d3rnwi7ovrs97.amplifyapp.com** (SSM `/frostlink/dev/web-app-url`)

## Run locally

```bash
corepack pnpm --filter @frostlink/scripts web-env -- --stage dev   # writes apps/web/.env.local from SSM (needs AWS credentials)
corepack pnpm --filter web dev                                     # http://localhost:5173 (the only local origin CORS allows)
```

Sign in with your own email. SES is in sandbox, so the address must be verified in SES first: ask P1.

## Deploy

```bash
corepack pnpm --filter @frostlink/scripts deploy-web -- --stage dev
```

It builds with the stage's IDs, zips `dist/` and uploads it to the stage's Amplify app (`WebApp` in `services/core/template.yaml`). No Git connection or token is involved.

## Screens

| Path | Screen | Requirements | Backend |
| --- | --- | --- | --- |
| `/sign-in` | Email → 8-digit code, 60 s resend | OTP-1…5 | Cognito ✅ |
| `/` | Nearby: the area's Warm Street, then missions and mission requests, newest first | MIS-1, MRQ-2 | `GET /missions`, `GET /mission-requests` (built, deploy pending) |
| `/missions` | Coming up, Asked for (most wanted first), Finished; Host (managers) and Ask (anyone) | MIS-1, MRQ-1…3 | built, deploy pending |
| `/missions/:id` | Warm Street, roles (join, leave), pledge, host confirms, finish and result | MIS-2, MIS-3, MIS-4, MIS-7 | built, deploy pending |
| `/missions/new`, `/missions/ask` | Host a mission (optionally from a request); ask for one | MIS-1, MRQ-1, MRQ-3 | built, deploy pending |
| `/report` | Category → details → location (accuracy dial + map with a draggable pin) → check and send; draft in IndexedDB | REP-1…6, QUA-1, QUA-2 | `POST /reports` ⏳ P3. Sending is off until `VITE_REPORTS_LIVE=true` |
| `/me` | Name, alerts near home, duty, travel and offers | HOM-1, HOM-5, VOL-1, VOL-2 | `PUT /me` ✅ |
| `/volunteer/apply` | Application with photo, rules, 18+ | TRU-1 | `POST /photo-links`, `POST /volunteer-applications` ✅ |
| `/manage/volunteers`, `/manage/volunteers/:id` | List by status; approve, make Trusted, reject, suspend | TRU-2, TRU-3, MAN-3 | ✅ |
| `/admin` | Areas with manager counts; appoint and remove managers | MAN-4 | ✅ |

Not built yet: incident status page, volunteer offers and active job, manager queue, inbox and WebSocket. They wait for the P2/P3 endpoints.

## Code map

- `src/components/ui/`: buttons, fields, groups, status badges, the screen shell, toasts, hand-drawn icons. Reuse before adding.
- `src/components/location-fix.tsx`: the accuracy dial (the one bold element).
- `src/lib/`: `api.ts` (ID token, Idempotency-Key, errors), `auth.ts` (Cognito email code), `queries.ts` (one hook per endpoint), `use-location-fix.ts`, `drafts.ts`, `time.ts` (IST).
- `src/features/<screen>/`: one folder per screen.
- Text: `locales/en.json` only. Validation: the shared Zod schemas only.
