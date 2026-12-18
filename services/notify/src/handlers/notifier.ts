// SQS → notifier: delivers each Event to its recipients' inboxes, then pushes once (design §6.10).
// Owner: P3. A message that fails (e.g. an inbox write is throttled) is returned to the queue alone;
// a retry is safe because entries already saved are skipped (NOT-5). After 3 tries it goes to the DLQ.
import type { SQSBatchResponse, SQSEvent } from 'aws-lambda';
import { readOutboxItem } from '../adapters/outbox-message.ts';
import { connections, inbox, logger, pusher } from '../adapters/wiring.ts';
import { deliverEvent } from '../domain/deliver-event.ts';

export async function handler(event: SQSEvent): Promise<SQSBatchResponse> {
  const batchItemFailures: SQSBatchResponse['batchItemFailures'] = [];

  for (const record of event.Records) {
    const item = readOutboxItem(record.body);
    if (!item) {
      logger.warn('message without an Events item skipped', { messageId: record.messageId });
      continue;
    }
    try {
      // Counts only: params never reach the logs (NOT-7).
      const report = await deliverEvent({ inbox, connections, pusher }, item, new Date());
      logger.info('event delivered', { ...report });
    } catch (error) {
      logger.error('event delivery failed', error as Error);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
}
