import { describe, expect, it } from 'vitest';
import { accepted, created, noContent, ok, problem } from './responses.ts';

describe('http responses', () => {
  it('ok() returns 200 with a JSON body', () => {
    const response = ok({ userId: 'u1' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(JSON.parse(response.body ?? '')).toEqual({ userId: 'u1' });
  });

  it('created() sets the Location header', () => {
    const response = created({ userId: 'u1' }, '/me');
    expect(response.statusCode).toBe(201);
    expect(response.headers.location).toBe('/me');
  });

  it('accepted() returns 202', () => {
    expect(accepted({ reportId: 'r1' }).statusCode).toBe(202);
  });

  it('noContent() returns 204 without a body', () => {
    const response = noContent();
    expect(response.statusCode).toBe(204);
    expect(response.body).toBeUndefined();
  });

  it('problem() returns the shared error shape', () => {
    const response = problem(403, {
      code: 'CANNOT_DECIDE_OWN_APPLICATION',
      message: 'Managers cannot decide their own application',
      requestId: 'req-1',
    });
    expect(response.statusCode).toBe(403);
    expect(JSON.parse(response.body ?? '')).toMatchObject({
      code: 'CANNOT_DECIDE_OWN_APPLICATION',
    });
  });

  it('problem() refuses a success status', () => {
    expect(() => problem(200, { code: 'INTERNAL', message: 'x', requestId: 'req-1' })).toThrow(
      RangeError,
    );
  });
});
