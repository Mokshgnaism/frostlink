// Bundles every Lambda entry point into dist/<name>/index.mjs for SAM (copied from services/core; owner of this copy: P3).
// We bundle ourselves instead of SAM's esbuild builder because that runs `npm install`,
// which cannot resolve pnpm `workspace:*` packages.
import { build } from 'esbuild';
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';

const ENTRY_DIRS = ['src/triggers', 'src/handlers'];
const OUT_DIR = 'dist';

async function listEntries() {
  const entries = [];
  for (const dir of ENTRY_DIRS) {
    let files;
    try {
      files = await readdir(dir);
    } catch {
      continue; // folder not created yet
    }
    for (const file of files) {
      if (file.endsWith('.ts') && !file.endsWith('.test.ts')) {
        entries.push(path.join(dir, file));
      }
    }
  }
  return entries;
}

await rm(OUT_DIR, { recursive: true, force: true });
const entries = await listEntries();

await Promise.all(
  entries.map((entry) =>
    build({
      entryPoints: [entry],
      outfile: path.join(OUT_DIR, path.basename(entry, '.ts'), 'index.mjs'),
      bundle: true,
      platform: 'node',
      target: 'node22',
      format: 'esm',
      sourcemap: true,
      minify: false,
      external: ['@aws-sdk/*'], // provided by the Lambda runtime
      banner: {
        js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
      },
    }),
  ),
);

process.stdout.write(`Bundled ${String(entries.length)} function(s) into ${OUT_DIR}/\n`);
