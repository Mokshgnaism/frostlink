# Notify stack

SAM stack `frostlink-notify-<stage>` in `ap-south-1`. Code owner: P3. It holds the event bus (with an archive), the Pipe from the core's Events stream, the SQS queue and DLQ, the notifier, the Inbox and Connections tables, `POST /live/ticket`, `GET /inbox` and the WebSocket API. Endpoints and message shapes: [docs/api/p3-events-notify.md](../../docs/api/p3-events-notify.md).

The core never calls this stack. It reads from the core only through SSM parameters (Users table name, user pool, client IDs) and the Events stream ARN.

## Deploy

Deploy the core stack first: this stack reads its SSM parameters.

```bash
corepack pnpm install
cd services/notify
node build.mjs && sam build
sam deploy                                   # dev; the Pipe is skipped until EventsStreamArn is set
```

Outputs: `NotifyApiUrl`, `WsUrl`, `EventBusName`, also in SSM under `/frostlink/<stage>/notify-api-url`, `ws-url`, `event-bus-name`.

## Connect the core (once P2's Events table exists)

The Events table needs `StreamSpecification: { StreamViewType: NEW_IMAGE }`. Then:

```bash
sam deploy --parameter-overrides Stage=dev EventsStreamArn=<Events table stream ARN>
```

## Try it by hand

1. Get an ID token for a test account (see [services/core/README.md](../core/README.md)).
2. `curl -X POST -H "Authorization: Bearer $TOKEN" $NOTIFY_API_URL/live/ticket` returns a ticket.
3. `npx wscat -c "$WS_URL?ticket=<ticket>"`, then send `{"action":"ping"}`. You get `{"type":"PONG",…}`.
4. With no Events table yet, put a test event on the bus to see a push and an inbox entry:

   ```bash
   aws events put-events --entries '[{"EventBusName":"frostlink-dev","Source":"frostlink.core","DetailType":"Event","Detail":"{\"dynamodb\":{\"NewImage\":{\"pk\":{\"S\":\"USER#<sub>\"},\"sk\":{\"S\":\"01JFR0000000000000000000AA\"},\"type\":{\"S\":\"TEST\"},\"notify\":{\"L\":[{\"M\":{\"userId\":{\"S\":\"<sub>\"},\"template\":{\"S\":\"VOLUNTEER_APPROVED\"}}}]}}}}"}]'
   ```

   Send it twice: the second creates no new inbox entry (`NOT-5`).

5. `curl -H "Authorization: Bearer $TOKEN" $NOTIFY_API_URL/inbox` shows the entry once.

## Test 11: notifier stopped

Turn off the notifier's queue trigger. Don't set its concurrency to 0: throttled messages count as failed receives and would end up in the DLQ.

```bash
UUID=$(aws lambda list-event-source-mappings --function-name frostlink-dev-notifier --query 'EventSourceMappings[0].UUID' --output text)
aws lambda update-event-source-mapping --uuid $UUID --no-enabled
# run tests 2 and 3: they must still pass; messages wait in the queue
aws lambda update-event-source-mapping --uuid $UUID --enabled   # missed messages are delivered
```
