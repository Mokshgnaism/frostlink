# P1 API: platform, auth and trust

Owner: **P1** (`Mokshgnaism`). Conventions (auth header, errors, idempotency, time format) are in [README.md](README.md) and are not repeated here.

Requirements covered: `OTP-1…5`, `TRU-1`, `TRU-2`, `TRU-3`, `TRU-9`, `VOL-1`, `VOL-2`, `MAN-4`.

---

## 1. What P1 owns

| Piece | Where |
| --- | --- |
| Cognito user pool, app clients, pre-sign-up trigger, SES | `services/core/template.yaml` |
| `withApi` middleware (JWT → fresh user read, roles, Zod parsing, idempotency, error mapping) | `packages/backend/src/middleware/` |
| `Users` table schema and its GSIs | `services/core/template.yaml` |
| Endpoints in §3 | `services/core/src/handlers/{me,update-me,volunteer-applications,manager-volunteers,manager-volunteer,manager-volunteer-decision,admin-managers,admin-manager-change,areas}.ts` (one Lambda each) |
| Domain rules | `services/core/src/domain/{me,volunteers,managers,areas}.ts` (pure) and `user-use-cases.ts` (load → rule → save) |
| Stores | `packages/backend/src/users/` (`UserStore`, `UserDirectory`) and `packages/backend/src/areas/` (`AreaStore`), each with a DynamoDB and an in-memory version |
| Live check | `scripts/seed.ts`, `scripts/smoke-p1.ts` (§8) |
| First admin and test accounts | `scripts/seed.ts` |

---

## 2. Sign-in flow (Cognito, no FrostLink endpoint)

Sign-in happens in the browser. P4 builds the screens; P1 owns the Cognito configuration and this contract.

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant W as Web app
    participant C as Cognito
    participant T as Pre-sign-up trigger (P1)
    participant S as SES
    participant A as Core API

    U->>W: enters email
    W->>C: signUp(email), no password
    C->>T: PreSignUp
    T-->>C: autoConfirmUser, autoVerifyEmail
    Note over W,C: "UsernameExistsException" is ignored, so new and returning users take one path (OTP-5)
    W->>C: signIn(USER_AUTH, EMAIL_OTP)
    C->>S: send code
    S-->>U: email with code
    U->>W: enters code
    W->>C: confirmSignIn(code)
    C-->>W: ID + access + refresh tokens
    W->>A: GET /me (Bearer ID token)
    A-->>W: Me (profile is created on the first call)
```

### 2.1 Client code (reference for P4)

```ts
import { signUp, signIn, confirmSignIn } from 'aws-amplify/auth';

export async function requestCode(email: string): Promise<void> {
  try {
    await signUp({ username: email, options: { userAttributes: { email } } });
  } catch (error) {
    if ((error as Error).name !== 'UsernameExistsException') throw error;
  }
  await signIn({
    username: email,
    options: { authFlowType: 'USER_AUTH', preferredChallenge: 'EMAIL_OTP' },
  });
  // nextStep.signInStep === 'CONFIRM_SIGN_IN_WITH_EMAIL_CODE'
}

export async function submitCode(code: string): Promise<boolean> {
  const { isSignedIn } = await confirmSignIn({ challengeResponse: code });
  return isSignedIn;
}
```

### 2.2 Cognito errors → UI error codes

These are client-side codes; P4 adds their text to `en.json`.

| Cognito error | UI code | Requirement |
| --- | --- | --- |
| `CodeMismatchException` | `OTP_WRONG` | `OTP-4` |
| `ExpiredCodeException` | `OTP_EXPIRED` | `OTP-2` |
| `NotAuthorizedException` after repeated wrong codes | `OTP_TOO_MANY_ATTEMPTS`: go back to the email step | `OTP-4` |
| `LimitExceededException`, `TooManyRequestsException` | `RATE_LIMITED` | `OTP-3` |
| anything else | `SIGN_IN_FAILED` | |

- Every message is the same for known and unknown emails (`OTP-5`).
- The resend button counts down 60 s on the client (`OTP-3`); Cognito also throttles.

### 2.3 Cognito configuration

| Setting | Value |
| --- | --- |
| Feature plan | Essentials |
| Sign-in identifier | email (case-insensitive) |
| App client `web` | `ALLOW_USER_AUTH`, `ALLOW_REFRESH_TOKEN_AUTH`; first factor `EMAIL_OTP` only; no client secret |
| App client `test` (**dev stage only**) | `ALLOW_ADMIN_USER_PASSWORD_AUTH`, for `scripts/scenarios` |
| Email sender | SES, verified domain or address in `ap-south-1` |
| Managed login domain | Configured (Cognito requires it for passwordless); not used by our UI |
| Token lifetimes | ID/access 60 min, refresh 30 days |
| Pre-sign-up trigger | Sets `autoConfirmUser` and `autoVerifyEmail` to `true` |
| Code lifetime | Fixed by Cognito. **Check it is ≤ 5 minutes (`OTP-2`) when setting up**; if it differs, tell the team |

---

## 3. Endpoints

`userId` is the Cognito `sub`. It is UUID-shaped, but its version and variant bits are not RFC 4122 (e.g. `b1839daa-9071-7084-f272-a35caef94a02`), so the schema accepts any 8-4-4-4-12 hex ID. All other IDs are ULIDs.

### Types used in this section

```ts
type UserId = string;                       // Cognito sub (UUID)
type Role = 'MEMBER' | 'MANAGER' | 'ADMIN';
type VolunteerStatus = 'NOT_APPLIED' | 'APPLICANT' | 'APPROVED' | 'TRUSTED';
type JobType = 'BLANKETS' | 'WARM_CLOTHES' | 'FOOD' | 'TRANSPORT' | 'HAZARD_CHECK';
type IdType = 'AADHAAR' | 'PAN' | 'VOTER_ID' | 'DRIVING_LICENCE' | 'PASSPORT' | 'COLLEGE_ID' | 'OTHER_GOVT_ID';
type MeetingMode = 'IN_PERSON' | 'VIDEO_CALL';

interface PersonRef { userId: UserId; displayName: string }

interface ApprovalSummary {
  areaIds: AreaId[];
  jobTypes: JobType[];
  approvedBy: PersonRef & { group: string };   // shown to reporters (TRU-7)
  approvedAt: IsoDateTime;
  expiresAt: IsoDateTime;                      // approvedAt + 90 days (TRU-9)
}
```

---

### 3.1 `GET /me`

Returns the signed-in user. Creates their profile on the first call.

**Who:** any signed-in user, including suspended ones (so the app can show "Your account is suspended").

**Response `200`**

```ts
interface Me {
  userId: UserId;
  email: string;
  displayName: string | null;          // first name; shown to reporters (TRU-7)
  photoUrl: string | null;             // presigned GET, valid 5 min
  role: Role;
  managerOf: AreaId[];                 // empty unless MANAGER
  managerGroup: string | null;         // e.g. "NSS unit, IIT (ISM)"
  openReports: number;                 // REP-7 counter
  home: LatLng | null;                 // own saved home, rounded to ~100 m; null = no alerts near home (HOM-1)
  volunteer: VolunteerSelf | null;     // null when NOT_APPLIED
  createdAt: IsoDateTime;
}

interface VolunteerSelf {
  status: Exclude<VolunteerStatus, 'NOT_APPLIED'>;
  suspended: boolean;
  applicationAreaId: AreaId;
  applicationSubmittedAt: IsoDateTime;
  approval: ApprovalSummary | null;    // null while APPLICANT
  preferences: { travelKm: number; offersNow: JobType[] };
  duty: { onDuty: boolean; until: IsoDateTime | null; base: LatLng | null }; // base rounded to ~100 m
  activeIncidentId: Ulid | null;
  confirmedJobs: number;
}
```

**Example**

```json
{
  "userId": "5f1c2a9e-3b7d-4c11-9a0e-2d6f8b4c7e13",
  "email": "test.volunteer1@example.com",
  "displayName": "Ravi",
  "photoUrl": "https://frostlink-dev-photos.s3.ap-south-1.amazonaws.com/profile/…",
  "role": "MEMBER",
  "managerOf": [],
  "managerGroup": null,
  "openReports": 0,
  "volunteer": {
    "status": "APPROVED",
    "suspended": false,
    "applicationAreaId": "iitism-campus",
    "applicationSubmittedAt": "2026-12-19T04:10:00Z",
    "approval": {
      "areaIds": ["iitism-campus"],
      "jobTypes": ["BLANKETS", "FOOD"],
      "approvedBy": { "userId": "b2…", "displayName": "Asha", "group": "NSS unit, IIT (ISM)" },
      "approvedAt": "2026-12-19T06:00:00Z",
      "expiresAt": "2027-03-19T06:00:00Z"
    },
    "preferences": { "travelKm": 5, "offersNow": ["BLANKETS"] },
    "duty": { "onDuty": true, "until": "2026-12-19T16:00:00Z", "base": { "lat": 23.814, "lng": 86.441 } },
    "activeIncidentId": null,
    "confirmedJobs": 0
  },
  "createdAt": "2026-12-19T04:00:00Z"
}
```

**Rules**

- If the approval has expired, the response shows `status: "APPLICANT"` and `approval: null`. The stored record is updated the next time it is written (`TRU-9`).
- If `duty.until` has passed, the response shows `onDuty: false`.

---

### 3.2 `PUT /me`

Updates the user's name, home (for alerts near home, `HOM-1`), volunteer preferences and duty status (`VOL-1`, `VOL-2`). Every field is optional. Send only what changes.

**Who:** any signed-in user, but `preferences` and `duty` need an `APPROVED`/`TRUSTED` volunteer who is not suspended and whose approval has not expired.

**Request**

```ts
interface UpdateMeRequest {
  displayName?: string;                          // 1–40 chars, trimmed
  preferences?: {
    travelKm?: number;                           // integer 1–10
    offersNow?: JobType[];                       // must be a subset of approval.jobTypes (VOL-1)
  };
  home?: LatLng | null;                          // any user: opt in to alerts near home, or null to delete (HOM-1)
  duty?:
    | { onDuty: true; base: LatLng }             // base must be inside an approved area
    | { onDuty: false };
}
```

**Response `200`:** `Me`

**Errors**

| Code | HTTP | When |
| --- | --- | --- |
| `VALIDATION_FAILED` | 400 | Bad shape; `field` names it |
| `NOT_A_VOLUNTEER` | 403 | `preferences` or `duty` sent by a non-approved user |
| `ACCOUNT_SUSPENDED` | 403 | Suspended volunteer |
| `APPROVAL_EXPIRED` | 403 | Approval older than 90 days |
| `JOB_TYPE_NOT_APPROVED` | 403 | `offersNow` outside the approved job types (`VOL-1`) |
| `OUTSIDE_APPROVED_AREA` | 403 | `duty.base` outside every approved area |

**Rules**

- Going on duty sets `until = now + 4 h` and rounds `base` to 0.001° (~100 m). Going off duty deletes `base` (`SAF-8`, design §5.4).
- **Duty length is not divided by `TIME_SCALE`.** Demo mode would otherwise switch volunteers off after 4 minutes, in the middle of filming.
- Going off duty while holding a place is allowed: the volunteer keeps the current job and gets no new offers.
- Duty is written to the sparse `byAreaDuty` GSI (`pk = dutyArea`, `sk = onDutyUntil`), which P2's `OfferWave` reads.

---

### 3.3 `POST /volunteer-applications`

Step 1 of approval: **Apply**. Steps 2–4 (meet, agree, approve) happen in person and end with §3.6.

**Who:** any signed-in user with `volunteer = null` (status `NOT_APPLIED`).

**Request**

```ts
interface VolunteerApplicationRequest {
  fullName: string;                 // 2–80 chars
  displayName: string;              // first name shown to reporters, 1–40
  photoKey: string;                 // from POST /photo-links with kind "PROFILE" (§3.10); must be under profile/<your userId>/
  organisation: string;             // college or organisation, 2–100
  areaId: AreaId;                   // from GET /areas
  helpOffered: JobType[];           // at least 1
  ageConfirmed18Plus: true;
  safetyRulesAccepted: true;        // no face photos, never share a location, etc.
  safetyRulesVersion: string;       // e.g. "2026-12-18"
}
```

**Response `201`:** `Me` (now with `volunteer.status = "APPLICANT"`); `Location: /me`

**Errors:** `400 VALIDATION_FAILED`, `404 AREA_NOT_FOUND`, `409 ALREADY_APPLIED` (with `details.current` = current status).

**Effects**

- The user becomes `APPLICANT`. They still receive no offers, and the API refuses their accepts (`TRU-1`).
- Adds a priority-6 "volunteer approval" item to the manager queue of `areaId` (the item format is needed from P3, §6).
- Writes event `VOLUNTEER_APPLIED`, notifying that area's managers.

---

### 3.4 `GET /manager/volunteers`

The list of volunteers and applicants a manager can act on.

**Who:** `MANAGER` (only their own areas) or `ADMIN` (all).

**Query:** `areaId` (required for managers with more than one area), `status` = `APPLICANT` \| `APPROVED` \| `TRUSTED` \| `SUSPENDED`, `limit`, `cursor`.

**Response `200`**

```ts
interface VolunteerList { items: VolunteerSummary[]; nextCursor: string | null }

interface VolunteerSummary {
  userId: UserId;
  fullName: string;
  displayName: string;
  photoUrl: string | null;          // presigned GET, 5 min; null if the volunteer has no photo
  organisation: string;
  areaId: AreaId;
  status: Exclude<VolunteerStatus, 'NOT_APPLIED'>;
  suspended: boolean;
  helpOffered: JobType[];
  submittedAt: IsoDateTime;
  approvalExpiresAt: IsoDateTime | null;
  confirmedJobs: number;            // helps the "Trusted after 3 confirmed jobs" decision
}
```

Sorted by `submittedAt`, oldest first, within each status. Without `status`, the list is grouped by status (`APPLICANT`, `APPROVED`, `SUSPENDED`, `TRUSTED`) and then by date. An approval that has expired is listed under its stored status but shown as `APPLICANT` (`TRU-9`).

Errors: `403 NOT_AREA_MANAGER`; `400 VALIDATION_FAILED` (`field: "query.areaId"`) when an admin, or a manager of several areas, leaves out `areaId`.

---

### 3.5 `GET /manager/volunteers/{userId}`

Everything a manager needs before deciding.

**Who:** a manager of the volunteer's application area or of any of their approved areas; or `ADMIN`.

**Response `200`**

```ts
interface VolunteerDetail extends VolunteerSummary {
  application: Omit<VolunteerApplicationRequest, 'photoKey'>;
  approvals: ApprovalRecord[];      // newest first
  decisions: DecisionRecord[];      // newest first
}

interface ApprovalRecord {          // TRU-3: every field required
  approvedBy: PersonRef;
  approvedAt: IsoDateTime;
  meetingMode: MeetingMode;
  idTypeChecked: IdType;            // the TYPE only; never the number or a copy
  reference: { name: string; relation: string };
  areaIds: AreaId[];
  jobTypes: JobType[];
  level: 'APPROVED' | 'TRUSTED';
  expiresAt: IsoDateTime;
}

interface DecisionRecord {
  action: VolunteerDecisionAction;
  by: PersonRef;
  at: IsoDateTime;
  reason: string;
}
```

Errors: `403 NOT_AREA_MANAGER`, `404 NOT_FOUND`.

---

### 3.6 `POST /manager/volunteers/{userId}/decision`

Approve, make Trusted, reject or suspend (`TRU-2`, `TRU-3`).

**Who:** a manager of the relevant area, or `ADMIN`. **Never for themselves.**

**Request**

```ts
type VolunteerDecisionAction = 'APPROVE' | 'MAKE_TRUSTED' | 'REJECT' | 'SUSPEND';

type VolunteerDecisionRequest =
  | {
      action: 'APPROVE';
      meetingMode: MeetingMode;
      idTypeChecked: IdType;
      reference: { name: string; relation: string };  // 2–80 chars each
      areaIds: AreaId[];                              // ≥ 1, each managed by the caller
      jobTypes: JobType[];                            // ≥ 1
      reason: string;                                 // 3–500 chars (MAN-3)
    }
  | { action: 'MAKE_TRUSTED'; reason: string }
  | { action: 'REJECT'; reason: string }
  | { action: 'SUSPEND'; reason: string };
```

**Response `200`:** `VolunteerDetail`

**Allowed changes**

| Action | From | To | Notes |
| --- | --- | --- | --- |
| `APPROVE` | `APPLICANT`, or suspended `APPROVED`/`TRUSTED` | `APPROVED`, `suspended = false` | New `ApprovalRecord`; `expiresAt = now + 90 days` (not scaled by `TIME_SCALE`) |
| `MAKE_TRUSTED` | `APPROVED`, not suspended | `TRUSTED` | Manager's choice; `confirmedJobs` is shown to help, not enforced |
| `REJECT` | `APPLICANT` | `NOT_APPLIED` | The user may apply again later |
| `SUSPEND` | `APPROVED`, `TRUSTED` | same status, `suspended = true` | Their place is returned at once (needs P2, §6); access closes on their next request (`TRU-4`) |

**Errors**

| Code | HTTP | When |
| --- | --- | --- |
| `VALIDATION_FAILED` | 400 | Any `TRU-3` field missing; `field` names it |
| `CANNOT_DECIDE_OWN_APPLICATION` | 403 | `userId` is the caller (`TRU-2`) |
| `NOT_AREA_MANAGER` | 403 | Caller doesn't manage the area(s) (`TRU-2`) |
| `NOT_FOUND` | 404 | No such volunteer |
| `INVALID_STATE` | 409 | Action not allowed from the current status; `details.current` |

**Effects**

- One DynamoDB transaction: user status, `APPROVAL#` or `DECISION#` item, Event, and removal of the manager-queue item.
- Events: `VOLUNTEER_APPROVED`, `VOLUNTEER_MADE_TRUSTED`, `VOLUNTEER_REJECTED` or `VOLUNTEER_SUSPENDED`. Each notifies the volunteer; suspension also notifies the area's managers.

**Example**

```http
POST /manager/volunteers/5f1c2a9e-3b7d-4c11-9a0e-2d6f8b4c7e13/decision
Authorization: Bearer eyJ…
Idempotency-Key: 3b0c6f0e-8d0a-4d8f-9a55-0c1d2e3f4a5b

{
  "action": "APPROVE",
  "meetingMode": "VIDEO_CALL",
  "idTypeChecked": "COLLEGE_ID",
  "reference": { "name": "Prof. Sharma", "relation": "Faculty advisor" },
  "areaIds": ["iitism-campus"],
  "jobTypes": ["BLANKETS", "FOOD"],
  "reason": "Met on video, college ID checked, reference confirmed"
}
```

---

### 3.7 `GET /admin/managers`

**Who:** `ADMIN`.

**Response `200`**

```ts
interface ManagerList { items: ManagerSummary[] }

interface ManagerSummary {
  userId: UserId;
  displayName: string | null;
  email: string;
  group: string;                    // partner group, e.g. "NSS unit, IIT (ISM)"
  areaIds: AreaId[];
  appointedBy: PersonRef;
  appointedAt: IsoDateTime;
}
```

---

### 3.8 `POST /admin/managers`

Appoint or remove a manager (`MAN-4`).

**Who:** `ADMIN`.

**Request**

```ts
type ManagerChangeRequest =
  | { action: 'APPOINT'; email: string; group: string; areaIds: AreaId[]; reason: string }
  | { action: 'REMOVE'; userId: UserId; reason: string };
```

**Response:** `200 ManagerSummary` for `APPOINT`; `204` for `REMOVE`.

**Errors:** `404 USER_NOT_FOUND` (the person must sign in once before they can be appointed), `404 AREA_NOT_FOUND`, `409 ALREADY_MANAGER`, `409 NOT_A_MANAGER`.

**Rules**

- `APPOINT` sets `role = MANAGER` and `managerOf`, and adds `userId → group` to each area item's `managers` map, in the same transaction (so core can notify them).
- `REMOVE` sets `role = MEMBER`. Their next request to any manager endpoint returns `403` (`MAN-4`).
- An admin is never appointed through this endpoint. The first admin is set by `scripts/seed.ts`.
- The pilot needs at least two managers per area. The response includes the header `X-Warning: FEWER_THAN_TWO_MANAGERS <areaId,…>` when an area has fewer than two after the change.
- Every appointment and removal is stored as a `ROLE#<iso>` item with the admin and the reason (`MAN-3`).

---

### 3.9 `GET /areas`

Pilot areas, for the application form and the duty map.

**Who:** any signed-in user.

**Response `200`**

```ts
interface AreaList { items: Area[] }
interface Area {
  areaId: AreaId;
  name: string;                     // "IIT (ISM) campus"
  centre: LatLng;
  radiusM: number;
  managerGroups: string[];          // shown to volunteers; no manager names
}
```

---

## 4. Data P1 owns (`Users` table)

| `pk` | `sk` | Attributes |
| --- | --- | --- |
| `USER#<sub>` | `PROFILE` | `email`, `displayName`, `fullName`, `photoKey`, `organisation`, `helpOffered`, `role`, `managerOf`, `managerGroup`, `managerAppointedBy`, `managerAppointedAt`, `volunteerStatus`, `suspended`, `applicationAreaId`, `applicationSubmittedAt`, `statusSubmittedAt` (GSI key, derived), `approvalAreaIds`, `approvalJobTypes`, `approvedBy`, `approvedAt`, `approvalExpiresAt`, `travelKm`, `offersNow`, `onDutyUntil`, `dutyArea`, `dutyBase`, `home`, `homeCell` (GSI key, derived), `activeIncidentId`*, `openReports`*, `confirmedJobs`*, `createdAt`, `version` |
| `USER#<sub>` | `APPLICATION#<iso>` | the `VolunteerApplicationRequest` fields + `submittedAt` (one per application; the newest is shown) |
| `USER#<sub>` | `APPROVAL#<iso>` | `ApprovalRecord` |
| `USER#<sub>` | `DECISION#<iso>` | `DecisionRecord` |
| `USER#<sub>` | `ROLE#<iso>` | manager appointment or removal: `action`, `by`, `at`, `reason`, `areaIds`, `group` |
| `AREAS` | `AREA#<id>` | `areaId`, `name`, `centre`, `radiusM`, `managers` (map `userId → group`). One partition, so listing areas is one Query |

Null fields are **left out** of stored items (several are GSI keys, and DynamoDB refuses NULL keys); reads restore them as `null`. Every P1 write is a transaction with `version = <read version>`, so two managers deciding at once cannot both win (`409 CONFLICT`).

\* Written by other sections in their own transactions: `activeIncidentId` by P2 (accept/release), `openReports` by P3 (intake) and P2 (final states), `confirmedJobs` by P2 (confirm). P1 only reads them; a P1 save never writes them (`FIELDS_WRITTEN_ELSEWHERE`), so it cannot overwrite a concurrent accept. Their writes need not change `version`.

**GSIs**

| Name | Partition key | Sort key | Used by |
| --- | --- | --- | --- |
| `byEmail` | `email` | — | `POST /admin/managers` |
| `byAreaStatus` | `applicationAreaId` | `statusSubmittedAt` (`<volunteerStatus>#<submittedAt>`, or `SUSPENDED#…`; absent when `NOT_APPLIED`) | `GET /manager/volunteers` |
| `byHomeCell` (sparse) | `homeCell` (geohash-5 of `home`) | — | `ResidentDirectory.residentsNear()` for alerts near home (HOM-2). Projects only `userId`, `home` |
| `byAreaDuty` (sparse) | `dutyArea` | `onDutyUntil` | P2's `OfferWave`. `dutyArea` is the approved area containing the duty base; it and `onDutyUntil` are removed when duty ends, on suspension and on re-approval |

---

## 5. Middleware contract (`withApi`) for every section

```ts
withApi(
  {
    auth: 'ANY' | 'APPROVED_VOLUNTEER' | 'MANAGER' | 'ADMIN',
    body?: ZodSchema,
    query?: ZodSchema,
    params?: ZodSchema,
    idempotent?: boolean,        // default true for POST/PUT; false = run every call (one-time tickets)
  },
  async (ctx: { user: UserRecord; body; query; params; requestId; logger }) => ApiResult,
)
```

- `ctx.user` is read with `ConsistentRead` on every request. `auth` levels are checked against it, never against the token.
- `APPROVED_VOLUNTEER` = status `APPROVED`/`TRUSTED`, not suspended, approval not expired.
- Domain errors from `packages/shared/src/errors` map to HTTP as in [README §4.2](README.md#42-errors).
- Idempotent routes need `ApiDeps.idempotency` (`DynamoIdempotencyStore` on the `IDEMPOTENCY_TABLE` env var, set in the core template's Globals) and the function needs `IdempotencyAccessPolicy`. Without the store an idempotent route answers 500, so it shows up at once in tests.

---

### 3.10 `POST /photo-links` (kind `PROFILE`)

An upload link for one JPEG. P1 serves `PROFILE` (the application photo); P2 adds the incident kinds to `PHOTO_KINDS` in `packages/shared/src/photos.ts` and to this handler.

**Who:** any signed-in user. **Not idempotent:** every call is a new link (`idempotent: false`), so no `Idempotency-Key` is needed.

**Request:** `{ "kind": "PROFILE" }`

**Response `200`**

```ts
interface PhotoLink {
  url: string;                      // S3 bucket URL: POST multipart form data here
  fields: Record<string, string>;   // append these first, then the file as "file"
  key: string;                      // profile/<userId>/<uuid>.jpg: send as photoKey
  maxBytes: number;                 // 2 MB for PROFILE; S3 refuses larger files (400)
  expiresAt: IsoDateTime;           // the link works for 5 minutes
}
```

The file must be `image/jpeg`; the web app shrinks it on the phone (≤ 900 px) and re-encodes it as JPEG, which also drops EXIF location data. The bucket is private; managers see the photo only through `photoUrl` (5-minute presigned GET).

---

## 6. Needs from other sections

| From | Need | Why | Status |
| --- | --- | --- | --- |
| P2 | `POST /photo-links` accepts `kind: "PROFILE"` (one photo, 2 MB) | Application photo (§3.3) | ✅ built by P1 (§3.10); P2 adds incident kinds |
| P2 | Export `returnPlace(userId, reason)` from the domain | Suspension must free the volunteer's place (§3.6) | ⏳ ask P2 |
| P2 | Event item shape and `notify[]` format in `packages/shared` | P1 writes `VOLUNTEER_*` events | ⏳ ask P2 |
| P3 | Manager-queue item format and the priority-6 key | Applications appear in the queue (§3.3) | ⏳ ask P3 |
| P3 | Notification templates for `VOLUNTEER_APPLIED/APPROVED/MADE_TRUSTED/REJECTED/SUSPENDED` | Messages to volunteers and managers | ⏳ ask P3 |
| P4 | Sign-in, application and volunteer-approval screens using §2 and §3 | | ⏳ P4 not yet named |

---

## 7. Tests P1 must pass

| Test | Proves |
| --- | --- |
| A new email gets one code and reaches the home screen; `GET /me` creates the profile | `OTP-1` |
| A used code and an expired code are both refused | `OTP-2`, requirements test 13 |
| Known and unknown emails see identical screens | `OTP-5` |
| An `APPLICANT` calling `PUT /me` with `duty` gets `403 NOT_A_VOLUNTEER` | `TRU-1` |
| A manager approving themselves gets `403 CANNOT_DECIDE_OWN_APPLICATION`; a manager of another area gets `403 NOT_AREA_MANAGER` | `TRU-2` |
| `APPROVE` without `reference` returns `400` with `field: "reference"` | `TRU-3` |
| A suspended volunteer's next call to any `APPROVED_VOLUNTEER` route returns `403 ACCOUNT_SUSPENDED` | `TRU-4`, `TRU-8` (with P2) |
| A removed manager's next `GET /manager/volunteers` returns `403` | `MAN-4` |
| `offersNow` outside the approved job types returns `403 JOB_TYPE_NOT_APPROVED` | `VOL-1` |
| An off-duty volunteer is not in `byAreaDuty` | `VOL-2` |
| An approval with `expiresAt` in the past shows as `APPLICANT` | `TRU-9` |

---

## 8. Status and live check

All endpoints in §3 are **deployed to dev** (see [PROGRESS.md](../../PROGRESS.md)). Not done yet: `VOLUNTEER_*` events and the manager-queue item (need P2's Events table and P3's queue format), and returning a suspended volunteer's place (needs P2's `returnPlace`). `Idempotency-Key` replay is live (#9).

```bash
# AWS credentials for the dev account, region ap-south-1
corepack pnpm --filter @frostlink/scripts seed -- --stage dev [--admin-email <your sign-in email>]
corepack pnpm --filter @frostlink/scripts smoke:p1 -- --stage dev   # 29 live checks; run the seed again afterwards
```

The seed creates the `iitism-campus` area and ten `@example.com` test accounts (admin, two managers, four approved volunteers, one Trusted volunteer, one applicant, one reporter); see `scripts/lib/test-accounts.ts`. They all share one password, stored only in SSM at `/frostlink/dev/test-account-password`. `scripts/lib/api-client.ts` signs any of them in through the dev-only test client and calls the API; the scenario tests (P3) can reuse it.
