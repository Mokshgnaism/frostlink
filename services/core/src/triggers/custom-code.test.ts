import type {
  CreateAuthChallengeTriggerEvent,
  DefineAuthChallengeTriggerEvent,
  VerifyAuthChallengeResponseTriggerEvent,
} from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import {
  emailDomain,
  makeHandler as makeCreate,
  newLoginCode,
  redactEmails,
} from './create-auth-challenge.ts';
import { handler as define } from './define-auth-challenge.ts';
import { codesMatch, handler as verify } from './verify-auth-challenge.ts';

type Round = DefineAuthChallengeTriggerEvent['request']['session'][number];
const base = {
  version: '1',
  region: 'ap-south-1',
  userPoolId: 'ap-south-1_test',
  userName: 'test-user',
  callerContext: { awsSdkVersion: 'test', clientId: 'web' },
};
const round = (result: boolean, metadata = 'CODE-123456'): Round => ({
  challengeName: 'CUSTOM_CHALLENGE',
  challengeResult: result,
  challengeMetadata: metadata,
});

function defineEvent(session: Round[], userNotFound = false): DefineAuthChallengeTriggerEvent {
  return {
    ...base,
    triggerSource: 'DefineAuthChallenge_Authentication',
    request: { userAttributes: { email: 'test.member@example.com' }, session, userNotFound },
    response: { challengeName: '', failAuthentication: false, issueTokens: false },
  };
}

describe('6-digit sign-in code (Forgot password, 21 Dec)', () => {
  it('codes are always 6 digits', () => {
    for (let i = 0; i < 200; i += 1) expect(newLoginCode()).toMatch(/^\d{6}$/);
  });

  it('asks for the code, signs in on the right one, stops after 3 wrong ones', async () => {
    expect((await define(defineEvent([]))).response.challengeName).toBe('CUSTOM_CHALLENGE');
    expect((await define(defineEvent([round(true)]))).response.issueTokens).toBe(true);
    const twoWrong = await define(defineEvent([round(false), round(false)]));
    expect(twoWrong.response.failAuthentication).toBe(false);
    const threeWrong = await define(defineEvent([round(false), round(false), round(false)]));
    expect(threeWrong.response.failAuthentication).toBe(true);
  });

  it('never signs in an unknown account', async () => {
    const result = await define(defineEvent([round(true)], true));
    expect(result.response.issueTokens).toBe(false);
  });

  it('emails one code per sign-in and reuses it after a wrong guess', async () => {
    const sent: string[] = [];
    const create = makeCreate({
      send: (_to, code) => {
        sent.push(code);
        return Promise.resolve();
      },
    });
    const event = (session: Round[], userNotFound = false): CreateAuthChallengeTriggerEvent => ({
      ...base,
      triggerSource: 'CreateAuthChallenge_Authentication',
      request: {
        userAttributes: { email: 'test.member@example.com' },
        challengeName: 'CUSTOM_CHALLENGE',
        session,
        userNotFound,
      },
      response: {
        publicChallengeParameters: {},
        privateChallengeParameters: {},
        challengeMetadata: '',
      },
    });
    const first = await create(event([]));
    expect(sent).toHaveLength(1);
    const code = first.response.privateChallengeParameters.answer;
    expect(code).toMatch(/^\d{6}$/);
    const second = await create(event([round(false, first.response.challengeMetadata)]));
    expect(second.response.privateChallengeParameters.answer).toBe(code);
    expect(sent).toHaveLength(1);
    await create(event([], true));
    expect(sent).toHaveLength(1);
  });

  it('a failed email fails the sign-in step, so the app can say so (22 Dec)', async () => {
    const create = makeCreate({
      send: () => Promise.reject(new Error('MessageRejected: someone@gmail.com')),
    });
    await expect(
      create({
        ...base,
        triggerSource: 'CreateAuthChallenge_Authentication',
        request: {
          userAttributes: { email: 'someone@gmail.com' },
          challengeName: 'CUSTOM_CHALLENGE',
          session: [],
          userNotFound: false,
        },
        response: {
          publicChallengeParameters: {},
          privateChallengeParameters: {},
          challengeMetadata: '',
        },
      }),
    ).rejects.toThrow('could not be sent');
  });

  it('accepts only the exact code', async () => {
    expect(codesMatch('042917', '042917')).toBe(true);
    expect(codesMatch('042917', ' 042917 ')).toBe(true);
    expect(codesMatch('042917', '42917')).toBe(false);
    expect(codesMatch(undefined, '042917')).toBe(false);
    const event: VerifyAuthChallengeResponseTriggerEvent = {
      ...base,
      triggerSource: 'VerifyAuthChallengeResponse_Authentication',
      request: {
        userAttributes: {},
        privateChallengeParameters: { answer: '042917' },
        challengeAnswer: '042918',
        userNotFound: false,
      },
      response: { answerCorrect: true },
    };
    expect((await verify(event)).response.answerCorrect).toBe(false);
  });
});

describe('code email logs (22 Dec)', () => {
  it('log only the provider, never the address', () => {
    expect(emailDomain('Someone@Gmail.com')).toBe('gmail.com');
    expect(redactEmails('Email address is not verified: someone.x@gmail.com, a@b.co.in')).toBe(
      'Email address is not verified: ***@gmail.com, ***@b.co.in',
    );
  });
});
