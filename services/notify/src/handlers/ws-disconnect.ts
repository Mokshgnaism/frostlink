// WebSocket $disconnect: forget the connection. Owner: P3.
import type { APIGatewayProxyResultV2, APIGatewayProxyWebsocketEventV2 } from 'aws-lambda';
import { connections, logger } from '../adapters/wiring.ts';
import { closeConnection } from '../domain/live-connections.ts';

export async function handler(
  event: APIGatewayProxyWebsocketEventV2,
): Promise<APIGatewayProxyResultV2> {
  try {
    await closeConnection(connections, event.requestContext.connectionId);
  } catch (error) {
    // The 2-hour TTL removes it anyway, and a push to it would answer GONE.
    logger.error('could not forget a closed connection', error as Error);
  }
  return { statusCode: 200 };
}
