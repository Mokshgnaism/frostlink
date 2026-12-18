// Reads the Events-table item out of an SQS message. Owner: P3.
//
// Path: Events stream → Pipe (INSERT only) → EventBridge bus → rule → SQS. The SQS body is the
// EventBridge envelope; its `detail` is the DynamoDB stream record, whose NewImage is still in
// DynamoDB JSON ({"S": …}, {"L": […]}). Pipes cannot unmarshal nested lists such as notify[], so
// the notifier does it here.
import type { AttributeValue } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';

interface BusEnvelope {
  detail?: { dynamodb?: { NewImage?: Record<string, AttributeValue> } };
}

/** The plain Events item carried by an SQS message body, or null if the body is not one. */
export function readOutboxItem(body: string): Record<string, unknown> | null {
  let envelope: BusEnvelope;
  try {
    envelope = JSON.parse(body) as BusEnvelope;
  } catch {
    return null;
  }
  const image = envelope.detail?.dynamodb?.NewImage;
  return image ? unmarshall(image) : null;
}
