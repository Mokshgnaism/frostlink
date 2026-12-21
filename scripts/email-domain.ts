// Sets up a FrostLink-owned domain for sending code emails (22 Dec), so Gmail, Outlook and Yahoo
// accept them. Sending "from" someone else's domain (a college address) fails their checks.
//
//   corepack pnpm --filter @frostlink/scripts email-domain --domain frostlink.in
//
// Safe to run again: it creates what is missing and prints where things stand.
//  1. Creates the SES domain identity with Easy DKIM (2048-bit keys).
//  2. Sets a custom MAIL FROM domain (mail.<domain>) so SPF passes for the domain itself.
//  3. Prints the DNS records a human must add at the domain seller, with their status.
//  4. Once everything is verified, prints the deploy command that switches the sender.
// Nothing secret is printed: DKIM CNAMEs and SPF/DMARC records are public by design.
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import {
  CreateEmailIdentityCommand,
  GetEmailIdentityCommand,
  PutEmailIdentityMailFromAttributesCommand,
  SESv2Client,
} from '@aws-sdk/client-sesv2';

const { values } = parseArgs({
  options: {
    domain: { type: 'string' },
    sender: { type: 'string', default: 'no-reply' },
    region: { type: 'string', default: 'ap-south-1' },
  },
});
const domain = values.domain?.trim().toLowerCase();
if (!domain || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) {
  throw new Error('Pass --domain, e.g. --domain frostlink.in');
}
const region = values.region;
const mailFrom = `mail.${domain}`;
const ses = new SESv2Client({ region });

async function identity() {
  try {
    return await ses.send(new GetEmailIdentityCommand({ EmailIdentity: domain }));
  } catch (error) {
    if (error instanceof Error && error.name === 'NotFoundException') return null;
    throw error;
  }
}

let current = await identity();
if (!current) {
  await ses.send(
    new CreateEmailIdentityCommand({
      EmailIdentity: domain,
      DkimSigningAttributes: { NextSigningKeyLength: 'RSA_2048_BIT' },
    }),
  );
  process.stdout.write(`Created the SES identity for ${domain} with Easy DKIM.\n`);
  current = await identity();
}
if (current?.MailFromAttributes?.MailFromDomain !== mailFrom) {
  await ses.send(
    new PutEmailIdentityMailFromAttributesCommand({
      EmailIdentity: domain,
      MailFromDomain: mailFrom,
      BehaviorOnMxFailure: 'USE_DEFAULT_VALUE',
    }),
  );
  process.stdout.write(`Set the MAIL FROM domain to ${mailFrom}.\n`);
  current = await identity();
}
if (!current) throw new Error('The identity could not be read back');

const dkimStatus = current.DkimAttributes?.Status ?? 'NOT_STARTED';
const mailFromStatus = current.MailFromAttributes?.MailFromDomainStatus ?? 'PENDING';
const tokens = current.DkimAttributes?.Tokens ?? [];
const rows: [string, string, string, string][] = [
  ...tokens.map(
    (token) =>
      [
        'CNAME',
        `${token}._domainkey.${domain}`,
        `${token}.dkim.amazonses.com`,
        `DKIM: ${dkimStatus}`,
      ] as [string, string, string, string],
  ),
  ['MX', mailFrom, `10 feedback-smtp.${region}.amazonses.com`, `MAIL FROM: ${mailFromStatus}`],
  ['TXT', mailFrom, '"v=spf1 include:amazonses.com ~all"', `SPF: ${mailFromStatus}`],
  ['TXT', `_dmarc.${domain}`, '"v=DMARC1; p=none;"', 'DMARC: check with nslookup'],
];

process.stdout.write(`\nDNS records to add at your domain seller for ${domain}:\n\n`);
for (const [type, name, value, status] of rows) {
  process.stdout.write(`  ${type.padEnd(5)} ${name}\n        ${value}\n        (${status})\n\n`);
}
process.stdout.write(
  'Some sellers add the domain to the name for you: then enter only the part before ' +
    `".${domain}" in the name box.\n\n`,
);

const ready =
  current.VerifiedForSendingStatus === true &&
  dkimStatus === 'SUCCESS' &&
  mailFromStatus === 'SUCCESS';
if (!ready) {
  process.stdout.write(
    'Not verified yet. DNS changes usually show up within 15-60 minutes (up to 72 hours). ' +
      'Run this again to check.\n',
  );
} else {
  const account = execFileSync(
    'aws',
    ['sts', 'get-caller-identity', '--query', 'Account', '--output', 'text'],
    { encoding: 'utf8', shell: process.platform === 'win32' },
  ).trim();
  const from = `${values.sender}@${domain}`;
  process.stdout.write(
    `Verified. Switch the sender by deploying the core stack with:\n\n` +
      `  sam deploy --config-env default --parameter-overrides Stage=dev ` +
      `SesFromEmail=${from} SesIdentityArn=arn:aws:ses:${region}:${account}:identity/${domain}\n\n` +
      'Then send a test code to a Gmail address and check the auth-mail log group.\n',
  );
}
