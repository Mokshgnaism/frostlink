# FrostLink API

Owner of this page: **P1** (`Mokshgnaism`). Each section's endpoints are specified by their owner in `p<N>-*.md` (see [CLAUDE.md](../../CLAUDE.md)).

This page defines the **conventions every endpoint follows**, because the shared middleware in `packages/backend` enforces them (P1). Endpoint specs must not redefine them.

---

## 1. Base URLs

| Stack | Base | Example |
| --- | --- | --- |
| Core REST | `https://<core-api-id>.execute-api.ap-south-1.amazonaws.com` | `GET /incidents` |
| Notify REST | `https://<notify-api-id>.execute-api.ap-south-1.amazonaws.com` | `POST /live/ticket` |
| Notify WebSocket | `wss://<ws-api-id>.execute-api.ap-south-1.amazonaws.com/<stage>` | `?ticket=…` |

The web app reads all three from `VITE_CORE_API_URL`, `VITE_NOTIFY_API_URL` and `VITE_WS_URL`. Both REST APIs use HTTP API **`$default` stages**, so the stage name does not appear in their paths. The WebSocket API has no `$default` stage, so its stage name stays in the URL.

## 2. Authentication

- Sign-in happens **in the browser with Cognito** (`aws-amplify` Auth, `USER_AUTH` + `EMAIL_OTP`). There is no FrostLink sign-in endpoint. See [p1-platform-auth.md §2](p1-platform-auth.md#2-sign-in-flow-cognito-no-frostlink-endpoint).
- Every REST call sends `Authorization: Bearer <Cognito ID token>`.
- The API Gateway JWT authorizer checks the signature, expiry and audience. Then `withApi` **re-reads the user from DynamoDB on every request**, so suspension and manager removal take effect on the next request (`TRU-4`, `MAN-4`). Never trust roles or groups inside the token.
- No token, or a bad token → `401`. Valid token but not allowed → `403`.

## 3. Request conventions

| Rule | Detail |
| --- | --- |
| Content type | `application/json; charset=utf-8` both ways |
| Field names | `camelCase` |
| IDs | ULID strings, 26 chars, e.g. `01JFQ7X3K9M2V8R6T4N0B5C1DE`. **Except user IDs**, which are the Cognito `sub` (UUID) |
| Times | ISO-8601 UTC with `Z`, e.g. `2026-12-19T15:30:00Z`. The UI converts to IST (`QUA-5`) |
| Coordinates | `{ "lat": number, "lng": number }`, WGS84 decimal degrees |
| Distances | Metres as numbers, unless the field name says otherwise (`travelKm`) |
| Enums | `UPPER_SNAKE_CASE` string literals |
| Idempotency | Every `POST`/`PUT` **must** send `Idempotency-Key: <uuid v4>` (missing or not a UUID v4 → `400`, `field: headers.idempotency-key`). Keys belong to the signed-in user. The same key with the same method, path and body within 1 hour returns the first **successful** response again, with header `Idempotent-Replayed: true`. Errors are not saved, so after an error the same key may be retried. The same key with a different request → `422 IDEMPOTENCY_KEY_REUSED`; while the first request is still running → `409 CONFLICT`. A few routes opt out (e.g. `POST /live/ticket`); their docs say so |
| Unknown fields | Rejected (`400`): schemas are `.strict()` |
| Pagination | `?limit=` (default 20, max 100) and `?cursor=` (opaque). Responses include `nextCursor: string \| null` |

## 4. Responses

### 4.1 Success

The resource itself is the response body, with no wrapper object. Status codes are:

| Code | When |
| --- | --- |
| `200` | Read or update succeeded |
| `201` | Something new was created; `Location` header points to it |
| `202` | Accepted for async processing (e.g. `POST /reports`) |
| `204` | Done, nothing to return |

### 4.2 Errors

Every error has the same body:

```ts
interface ApiError {
  code: ErrorCode;            // machine-readable, UPPER_SNAKE_CASE; the UI maps it via en.json errors.<code>
  message: string;            // English, for logs and developers. The UI shows en.json text, not this
  field?: string;             // dotted path of the bad field for 400, e.g. "location.lat" (REP-2)
  details?: Record<string, unknown>;
  requestId: string;          // matches the X-Ray trace / CloudWatch log line
}
```

| HTTP | `code` examples | Meaning |
| --- | --- | --- |
| `400` | `VALIDATION_FAILED` | Body, path or query failed the shared Zod schema; `field` says which |
| `401` | `UNAUTHENTICATED` | Missing, bad or expired token |
| `403` | `FORBIDDEN`, `ACCOUNT_SUSPENDED`, `NOT_AREA_MANAGER`, `CANNOT_DECIDE_OWN_APPLICATION`, `APPROVAL_EXPIRED` | Signed in, but not allowed |
| `404` | `NOT_FOUND` | Doesn't exist **or** the caller may not know it exists |
| `409` | `INVALID_STATE`, `PLACES_FULL`, `ALREADY_APPLIED`, `ALREADY_ACTIVE` | Valid request, but not in the current state. **Includes `details.current`** so the app can refresh |
| `409` | `CONFLICT` | Someone else changed the same record between our read and write (optimistic version check). Reload and retry |
| `422` | `IDEMPOTENCY_KEY_REUSED` | Same `Idempotency-Key`, different method, path or body |
| `429` | `TOO_MANY_OPEN_REPORTS`, `RATE_LIMITED` | Limit reached (`REP-7`) or throttled |
| `500` | `INTERNAL` | Bug; logged with `requestId` |

The full list of codes lives in `packages/shared/src/errors/codes.ts`. **Add a code there before using it.**

## 5. Shared types used by every section

These will be defined in `packages/shared`, which P2 owns. The list below is **P1's proposal**, so P2 can copy it, or change it and tell P1.

```ts
type Ulid = string;
type IsoDateTime = string;                  // UTC, ends with "Z"
interface LatLng { lat: number; lng: number }

type Role = 'MEMBER' | 'MANAGER' | 'ADMIN';
type VolunteerStatus = 'NOT_APPLIED' | 'APPLICANT' | 'APPROVED' | 'TRUSTED';
type JobType = 'BLANKETS' | 'WARM_CLOTHES' | 'FOOD' | 'TRANSPORT' | 'HAZARD_CHECK';
type AreaId = string;                       // e.g. "iitism-campus"
```

## 6. Endpoint index

Each owner writes and keeps up to date the specs for their own rows. ✅ = specified, ⏳ = owner to write.

| Method | Path | Owner | Spec |
| --- | --- | --- | --- |
| `GET` | `/me` | P1 | ✅ [p1](p1-platform-auth.md#31-get-me) |
| `PUT` | `/me` | P1 | ✅ [p1](p1-platform-auth.md#32-put-me) |
| `POST` | `/volunteer-applications` | P1 | ✅ [p1](p1-platform-auth.md#33-post-volunteer-applications) |
| `GET` | `/manager/volunteers` | P1 | ✅ [p1](p1-platform-auth.md#34-get-managervolunteers) |
| `GET` | `/manager/volunteers/{userId}` | P1 | ✅ [p1](p1-platform-auth.md#35-get-managervolunteersuserid) |
| `POST` | `/manager/volunteers/{userId}/decision` | P1 | ✅ [p1](p1-platform-auth.md#36-post-managervolunteersuseriddecision) |
| `GET` | `/admin/managers` | P1 | ✅ [p1](p1-platform-auth.md#37-get-adminmanagers) |
| `POST` | `/admin/managers` | P1 | ✅ [p1](p1-platform-auth.md#38-post-adminmanagers) |
| `GET` | `/areas` | P1 | ✅ [p1](p1-platform-auth.md#39-get-areas) |
| `GET` | `/incidents` | P2 | ⏳ |
| `GET` | `/incidents/{id}` | P2 | ⏳ |
| `GET` | `/incidents/{id}/location` | P2 | ⏳ |
| `GET` | `/incidents/{id}/access-log` | P2 | ⏳ |
| `POST` | `/incidents/{id}/accept` | P2 | ⏳ |
| `POST` | `/incidents/{id}/start` | P2 | ⏳ |
| `POST` | `/incidents/{id}/check-in` | P2 | ⏳ |
| `POST` | `/incidents/{id}/release` | P2 | ⏳ |
| `POST` | `/incidents/{id}/scene-reports` | P2 | ⏳ |
| `POST` | `/incidents/{id}/finish` | P2 | ⏳ |
| `POST` | `/incidents/{id}/confirm` | P2 | ⏳ |
| `POST` | `/incidents/{id}/complaint` | P2 | ⏳ |
| `POST` | `/incidents/{id}/cancel` | P2 | ⏳ |
| `POST` | `/photo-links` | P2 | ⏳ |
| `POST` | `/reports` | P3 | ⏳ |
| `GET` | `/reports/{id}` | P3 | ⏳ |
| `POST` | `/reports/{id}/match` | P3 | ⏳ |
| `GET` | `/manager/queue` | P3 | ⏳ |
| `POST` | `/manager/incidents/{id}/decision` | P3 | ⏳ |
| `POST` | `/live/ticket` (notify) | P3 | ⏳ |
| `GET` | `/inbox` (notify) | P3 | ⏳ |
| `WS` | messages on the live connection | P3 | ⏳ |
| `POST` | `/missions` (P1 priority) | *unassigned* | ⏳ |
