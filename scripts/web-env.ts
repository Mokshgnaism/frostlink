// Writes apps/web/.env.local with the deployed stage's public IDs (git-ignored). Owner: P1.
//
//   corepack pnpm --filter @frostlink/scripts web-env -- --stage dev
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { DescribeKeyCommand, LocationClient } from '@aws-sdk/client-location';
import { ssmParameter } from './lib/api-client.ts';

const { values } = parseArgs({ options: { stage: { type: 'string', default: 'dev' } } });
const stage = values.stage;

const [apiUrl, userPoolId, webClientId, mapKeyName] = await Promise.all([
  ssmParameter(`/frostlink/${stage}/core-api-url`),
  ssmParameter(`/frostlink/${stage}/user-pool-id`),
  ssmParameter(`/frostlink/${stage}/web-client-id`),
  ssmParameter(`/frostlink/${stage}/map-key-name`),
]);
// The map key ships in the page by design: it can only fetch tiles, from the app's own origin.
const mapKey = await new LocationClient({ region: process.env.AWS_REGION ?? 'ap-south-1' }).send(
  new DescribeKeyCommand({ KeyName: mapKeyName }),
);
await writeFile(
  new URL('../apps/web/.env.local', import.meta.url),
  [
    `VITE_API_URL=${apiUrl.replace(/\/$/, '')}`,
    `VITE_USER_POOL_ID=${userPoolId}`,
    `VITE_WEB_CLIENT_ID=${webClientId}`,
    `VITE_STAGE=${stage}`,
    `VITE_MAP_KEY=${mapKey.Key ?? ''}`,
    // POST /reports is deployed (P3 incident engine, 20 Dec): the report form sends.
    'VITE_REPORTS_LIVE=true',
    '',
  ].join('\n'),
);
process.stdout.write(`Wrote apps/web/.env.local for ${stage}\n`);
