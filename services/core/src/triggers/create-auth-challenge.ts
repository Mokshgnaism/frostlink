// Cognito "create auth challenge" trigger: makes a random 6-digit code and emails it through
// SES (owner: P1, added 21 Dec). A wrong guess reuses the same code, so one sign-in sends one
// email. The code lives only in Cognito's session (challenge metadata), never in a table or log.
import { randomInt } from 'node:crypto';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { LOGIN_CODE_DIGITS } from '@frostlink/shared';
import type { CreateAuthChallengeTriggerEvent } from 'aws-lambda';
import en from '../../../../locales/en.json' with { type: 'json' };

const PREFIX = 'CODE-';

export function newLoginCode(): string {
  return String(randomInt(0, 10 ** LOGIN_CODE_DIGITS)).padStart(LOGIN_CODE_DIGITS, '0');
}

export interface CodeMailer {
  send(to: string, code: string): Promise<void>;
}

class SesCodeMailer implements CodeMailer {
  private client: SESv2Client | null = null;

  async send(to: string, code: string): Promise<void> {
    this.client ??= new SESv2Client({});
    const text = en.emails.loginCode;
    await this.client.send(
      new SendEmailCommand({
        FromEmailAddress: `FrostLink <${process.env.SES_FROM_EMAIL ?? ''}>`,
        Destination: { ToAddresses: [to] },
        Content: {
          Simple: {
            Subject: { Data: text.subject.replace('{{code}}', code) },
            Body: { Text: { Data: text.body.replace('{{code}}', code) } },
          },
        },
      }),
    );
  }
}

export function makeHandler(mailer: CodeMailer) {
  return async (
    event: CreateAuthChallengeTriggerEvent,
  ): Promise<CreateAuthChallengeTriggerEvent> => {
    const previous = event.request.session
      .map((round) => round.challengeMetadata ?? '')
      .find((metadata) => metadata.startsWith(PREFIX));
    const code = previous ? previous.slice(PREFIX.length) : newLoginCode();
    const email = event.request.userAttributes.email;
    if (!previous && !event.request.userNotFound && email) await mailer.send(email, code);
    event.response.publicChallengeParameters = { digits: String(LOGIN_CODE_DIGITS) };
    event.response.privateChallengeParameters = { answer: code };
    event.response.challengeMetadata = `${PREFIX}${code}`;
    return event;
  };
}

export const handler = makeHandler(new SesCodeMailer());
