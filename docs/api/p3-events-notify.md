# P3 API: notifications, inbox and the live connection

Owner: **P3** (`MAHIREDDY87`). Conventions (auth, errors, pagination) are in [README.md](README.md). Design: [§6.10](../../FrostLink%20design%20document.md). Shared types: `packages/shared/src/notifications.ts`.

Base URLs come from SSM: `/frostlink/<stage>/notify-api-url` (REST) and `/frostlink/<stage>/ws-url` (WebSocket). The web app reads them as `VITE_NOTIFY_API_URL` and `VITE_WS_URL`.

---

## 1. How a message travels

```
core transaction ─► Events item {pk, sk=<ulid>, type, …, notify[]}
  ─► Events stream ─► Pipe (INSERT only) ─► EventBridge bus "frostlink-<stage>" (+ archive)
  ─► rule (source frostlink.core) ─► SQS (DLQ after 3) ─► notifier
notifier, per recipient: Inbox put (attribute_not_exists) ─► if new: push once to each open connection
```

- **Core decides who; the notifier decides how** (`NOT-1`). Core code never imports notify code.
- Inbox first, push second (`NOT-3`). A push is tried once; a closed connection is deleted (`NOT-4`).
- A replayed event finds its inbox entry already there, so nothing is saved or pushed again (`NOT-5`).
- Messages carry a **template key and safe params**, not text. The web app renders them from `en.json` (`QUA-4`).

## 2. The `notify[]` list (for whoever writes an Event)

Every Events item may carry `notify: NotifyRecipient[]`, validated with `NotifyListSchema` **when it is written**:

```ts
interface NotifyRecipient {
  userId: UserId;                 // Cognito sub
  template: NotificationTemplate; // see NOTIFICATION_TEMPLATES
  params: {                       // strict: nothing else is allowed (NOT-7)
    category?: string;            // UPPER_SNAKE_CASE, e.g. BLANKETS, FIRE
    roughKm?: number;             // whole km, 0–100
    state?: string;               // incident state after the change
  };
}
```

The notifier reads only `pk` (`INC#<ulid>` or `USER#<sub>`), `sk` (the event ULID, also the inbox sort key and the message time), `type` and `notify`. Up to 25 recipients per Event. A recipient that fails the schema is dropped and counted in the logs (`NOT-7`); the others are still delivered.

Templates: `OFFER_NEW`, `PLACE_ACCEPTED`, `VOLUNTEER_ON_THE_WAY`, `VOLUNTEER_CHECK_IN_DUE`, `SCENE_UPDATE`, `INCIDENT_REASSIGNED`, `INCIDENT_ESCALATED`, `INCIDENT_AWAITING_CONFIRMATION`, `INCIDENT_RESOLVED`, `INCIDENT_CANCELLED`, `WARNING_VERIFIED`, `WARNING_CLEARED`, `MANAGER_QUEUE_ITEM`, `VOLUNTEER_APPLIED`, `VOLUNTEER_APPROVED`, `VOLUNTEER_MADE_TRUSTED`, `VOLUNTEER_REJECTED`, `VOLUNTEER_SUSPENDED`. Add one to the shared list (and to `en.json`) before using it.

## 3. Endpoints

### 3.1 `POST /live/ticket`

Auth: any signed-in user (ID token). No body.

`200`:

```json
{ "ticket": "q3T0…43 chars…", "expiresAt": "2026-12-19T10:01:00.000Z" }
```

The ticket opens **one** connection within **60 seconds**. Only its SHA-256 hash is stored. Browsers can't send headers on a WebSocket, so this keeps the JWT out of URLs and logs.

### 3.2 `GET /inbox`

Auth: any signed-in user. Query: `limit` (default 20, max 100), `cursor`, `after` (an event ULID).

`200`: `Page<InboxEntry>`, newest first:

```json
{
  "items": [
    {
      "eventId": "01JFR0000000000000000000AA",
      "eventType": "OFFERS_SENT",
      "template": "OFFER_NEW",
      "params": { "category": "BLANKETS", "roughKm": 2 },
      "incidentId": "01JFQ7X3K9M2V8R6T4N0B5C1DE",
      "createdAt": "2026-12-19T10:00:00.000Z"
    }
  ],
  "nextCursor": null
}
```

With `after=<last eventId the app has>`, only newer entries are returned. The app calls this **once** after each (re)connect (`NOT-6`). It is not polling.

### 3.3 WebSocket

Connect: `wss://<ws-api>.execute-api.ap-south-1.amazonaws.com/<stage>?ticket=<ticket>`. A missing, used or expired ticket gets `401` and no connection.

| Direction | Message |
| --- | --- |
| app → server | `{"action":"ping"}` every 5 minutes (`LIVE_HEARTBEAT_SECONDS`). It keeps API Gateway's 10-minute idle timer from closing the socket |
| server → app | `{"type":"PONG","at":"…"}` |
| server → app | `{"type":"NOTIFICATION","entry":InboxEntry}` |

**Client rules (`NOT-6`, for P4):** reconnect after a close with `LIVE_RECONNECT_DELAYS_SECONDS` (1, 2, 4 … 60 s), getting a new ticket each time. After each successful connect, call `GET /inbox?after=<newest eventId seen>` once. Drop a `NOTIFICATION` whose `eventId` the app already has. API Gateway closes every connection after 2 hours, so reconnecting is normal.

## 4. Tests

| Requirement | Unit test (`services/notify/src/domain/*.test.ts`) | Live check |
| --- | --- | --- |
| `NOT-2` | push to an open connection | test 2 scenario, once the Events table exists |
| `NOT-3` | inbox entry exists before the push | test 12 |
| `NOT-4` | closed connection removed, failed push not retried | |
| `NOT-5` | replay creates no second entry or push | replay the bus archive |
| `NOT-6` | `after=` returns only missed entries | test 12 |
| `NOT-7` | params with an address/name/point refused, recipient dropped | |
| `NOT-1` | (structural: no imports across) | test 11: disable the notifier's SQS trigger, run tests 2 and 3 ([services/notify/README.md](../../services/notify/README.md)) |
