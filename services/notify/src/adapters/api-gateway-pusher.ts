// Pushes one message to one WebSocket connection through the API Gateway management API. Owner: P3.
import {
  ApiGatewayManagementApiClient,
  GoneException,
  PostToConnectionCommand,
} from '@aws-sdk/client-apigatewaymanagementapi';
import type { LiveServerMessage } from '@frostlink/shared';
import type { LivePusher, PushResult } from '../domain/ports.ts';

export class ApiGatewayPusher implements LivePusher {
  private readonly client: ApiGatewayManagementApiClient;

  /** `endpoint` is https://<ws-api-id>.execute-api.<region>.amazonaws.com/<stage>. */
  constructor(endpoint: string) {
    // maxAttempts 1: the SDK must not retry either (NOT-4).
    this.client = new ApiGatewayManagementApiClient({ endpoint, maxAttempts: 1 });
  }

  async push(connectionId: string, message: LiveServerMessage): Promise<PushResult> {
    try {
      await this.client.send(
        new PostToConnectionCommand({
          ConnectionId: connectionId,
          Data: new TextEncoder().encode(JSON.stringify(message)),
        }),
      );
      return 'SENT';
    } catch (error) {
      if (error instanceof GoneException) return 'GONE';
      throw error;
    }
  }
}
