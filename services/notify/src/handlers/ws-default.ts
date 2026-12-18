// WebSocket $default: the app's heartbeat {"action":"ping"} every 5 minutes (NOT-6). The message
// itself resets API Gateway's 10-minute idle timer; the PONG lets the app see the link is alive.
// Owner: P3.
import { LiveClientMessageSchema } from '@frostlink/shared';
import type { APIGatewayProxyResultV2, APIGatewayProxyWebsocketEventV2 } from 'aws-lambda';
import { logger, pusher } from '../adapters/wiring.ts';

function parseBody(body: string | undefined): unknown {
  try {
    return JSON.parse(body ?? '') as unknown;
  } catch {
    return null;
  }
}

export async function handler(
  event: APIGatewayProxyWebsocketEventV2,
): Promise<APIGatewayProxyResultV2> {
  const message = LiveClientMessageSchema.safeParse(parseBody(event.body));
  if (!message.success) {
    logger.info('unknown live message ignored');
    return { statusCode: 400 };
  }
  try {
    await pusher.push(event.requestContext.connectionId, {
      type: 'PONG',
      at: new Date().toISOString(),
    });
  } catch (error) {
    logger.warn('pong not sent', error as Error);
  }
  return { statusCode: 200 };
}
