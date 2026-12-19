// Builds apps/web for a stage and deploys it to that stage's Amplify app (a zip upload, so no
// Git connection or token is needed). Owner: P1.
//
//   corepack pnpm --filter @frostlink/scripts deploy-web -- --stage dev
import { execFileSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  AmplifyClient,
  CreateDeploymentCommand,
  GetJobCommand,
  StartDeploymentCommand,
} from '@aws-sdk/client-amplify';
import { ssmParameter } from './lib/api-client.ts';
import { zipDirectory } from './lib/zip.ts';

const { values } = parseArgs({ options: { stage: { type: 'string', default: 'dev' } } });
const stage = values.stage;
const root = fileURLToPath(new URL('..', import.meta.url));
const dist = fileURLToPath(new URL('../apps/web/dist', import.meta.url));
const zip = fileURLToPath(new URL('../apps/web/dist.zip', import.meta.url));
const windows = process.platform === 'win32';

/** `shell` only for .cmd shims (corepack) on Windows. */
function run(command: string, args: string[], shell = false): void {
  execFileSync(command, args, { cwd: root, stdio: 'inherit', shell });
}

run('node', [
  '--experimental-transform-types',
  '--no-warnings',
  'scripts/web-env.ts',
  '--stage',
  stage,
]);
run('corepack', ['pnpm', '--filter', 'web', 'build'], windows);

await rm(zip, { force: true });
await zipDirectory(dist, zip);

const appId = await ssmParameter(`/frostlink/${stage}/web-app-id`);
const url = await ssmParameter(`/frostlink/${stage}/web-app-url`);
const amplify = new AmplifyClient({});
const deployment = await amplify.send(new CreateDeploymentCommand({ appId, branchName: stage }));
if (!deployment.zipUploadUrl || !deployment.jobId) throw new Error('Amplify gave no upload URL');

const upload = await fetch(deployment.zipUploadUrl, {
  method: 'PUT',
  body: await readFile(zip),
  headers: { 'content-type': 'application/zip' },
});
if (!upload.ok) throw new Error(`Upload failed: ${String(upload.status)}`);
await amplify.send(
  new StartDeploymentCommand({ appId, branchName: stage, jobId: deployment.jobId }),
);

for (;;) {
  await new Promise((resolve) => setTimeout(resolve, 3000));
  const job = await amplify.send(
    new GetJobCommand({ appId, branchName: stage, jobId: deployment.jobId }),
  );
  const status = job.job?.summary?.status;
  process.stdout.write(`Deployment ${deployment.jobId}: ${String(status)}\n`);
  if (status === 'SUCCEED') break;
  if (status === 'FAILED' || status === 'CANCELLED') throw new Error(`Deployment ${status}`);
}
await rm(zip, { force: true });
process.stdout.write(`Live at ${url}\n`);
