// Cognito "create auth challenge" trigger: makes a random 6-digit code and emails it through
// SES (owner: P1, added 21 Dec). A wrong guess reuses the same code, so one sign-in sends one
// email. The code lives only in Cognito's session (challenge metadata), never in a table or log.
import { randomInt } from 'node:crypto';
import { Logger } from '@aws-lambda-powertools/logger';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { LOGIN_CODE_DIGITS } from '@frostlink/shared';
import type { CreateAuthChallengeTriggerEvent } from 'aws-lambda';
import en from '../../../../locales/en.json' with { type: 'json' };

const PREFIX = 'CODE-';
const logger = new Logger({ serviceName: 'frostlink-auth-code' });

/** SES messages can name the addresses involved; keep only their domains. */
export function redactEmails(text: string): string {
  return text.replace(/[^\s@<>"',;:]+@([A-Za-z0-9.-]+)/g, '***@$1');
}

/** Only the provider, e.g. "gmail.com": enough to spot a delivery pattern, never the person. */
export function emailDomain(email: string): string {
  return email.split('@')[1]?.toLowerCase() ?? 'unknown';
}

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
        // 22 Dec: bounces and complaints are logged through this set (template: AuthMailEvents).
        ...(process.env.SES_CONFIGURATION_SET
          ? { ConfigurationSetName: process.env.SES_CONFIGURATION_SET }
          : {}),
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
    if (!previous && !event.request.userNotFound && email) {
      let failure: string | null = null;
      try {
        await mailer.send(email, code);
        logger.info('sign-in code sent', { toDomain: emailDomain(email) });
      } catch (error) {
        // Never log the code or the address (the raw SES error can name the recipient).
        const reason = error instanceof Error ? error.name : 'Unknown';
        const detail = redactEmails(error instanceof Error ? error.message : String(error));
        logger.error('sign-in code not sent', { toDomain: emailDomain(email), reason, detail });
        failure = reason;
      }
      // Failing makes Cognito refuse the sign-in, so the app says the code could not be sent
      // instead of leaving the person waiting for an email that will never come.
      if (failure) throw new Error(`The sign-in code could not be sent (${failure})`);
    }
    event.response.publicChallengeParameters = { digits: String(LOGIN_CODE_DIGITS) };
    event.response.privateChallengeParameters = { answer: code };
    event.response.challengeMetadata = `${PREFIX}${code}`;
    return event;
  };
}

export const handler = makeHandler(new SesCodeMailer());
