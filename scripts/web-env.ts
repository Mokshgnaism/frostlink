// Writes apps/web/.env.local with the deployed stage's public IDs (git-ignored). Owner: P1.
//
//   corepack pnpm --filter @frostlink/scripts web-env -- --stage dev
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { ssmParameter } from './lib/api-client.ts';

const { values } = parseArgs({ options: { stage: { type: 'string', default: 'dev' } } });
const stage = values.stage;

const [apiUrl, userPoolId, webClientId] = await Promise.all([
  ssmParameter(`/frostlink/${stage}/core-api-url`),
  ssmParameter(`/frostlink/${stage}/user-pool-id`),
  ssmParameter(`/frostlink/${stage}/web-client-id`),
]);
await writeFile(
  new URL('../apps/web/.env.local', import.meta.url),
  [
    `VITE_API_URL=${apiUrl.replace(/\/$/, '')}`,
    `VITE_USER_POOL_ID=${userPoolId}`,
    `VITE_WEB_CLIENT_ID=${webClientId}`,
    `VITE_STAGE=${stage}`,
    '',
  ].join('\n'),
);
process.stdout.write(`Wrote apps/web/.env.local for ${stage}\n`);
