// WebSocket $connect: wss://…/<stage>?ticket=<ticket>. A bad ticket refuses the connection.
// Owner: P3. Never log the ticket.
import { isDomainError } from '@frostlink/shared';
import type { APIGatewayProxyResultV2, APIGatewayProxyWebsocketEventV2 } from 'aws-lambda';
import { connections, logger, tickets } from '../adapters/wiring.ts';
import { openConnection } from '../domain/live-connections.ts';

type ConnectEvent = APIGatewayProxyWebsocketEventV2 & {
  queryStringParameters?: Record<string, string | undefined>;
};

export async function handler(event: ConnectEvent): Promise<APIGatewayProxyResultV2> {
  const { connectionId } = event.requestContext;
  try {
    await openConnection(
      { tickets, connections },
      { ticket: event.queryStringParameters?.ticket, connectionId },
      new Date(),
    );
    logger.info('live connection opened');
    return { statusCode: 200 };
  } catch (error) {
    if (isDomainError(error)) {
      logger.info('live connection refused', { code: error.code });
      return { statusCode: 401 };
    }
    logger.error('live connection failed', error as Error);
    return { statusCode: 500 };
  }
}
