// One Lambda can serve several routes of the same permission set (design §7: functions are
// grouped by permission set). API Gateway's routeKey ("POST /missions/{missionId}/join") picks
// the handler; an unknown key is a 404 in the shared error shape.
import { problem } from '../http/responses.ts';
import type { ApiHandler } from './with-api.ts';

export function routeByKey(routes: Record<string, ApiHandler>): ApiHandler {
  return (event) => {
    const handler = routes[event.routeKey];
    if (handler) return handler(event);
    return Promise.resolve(
      problem(404, {
        code: 'NOT_FOUND',
        message: `No route ${event.routeKey}`,
        requestId: event.requestContext.requestId,
      }),
    );
  };
}
