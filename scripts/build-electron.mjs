import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const outDir = resolve('dist-electron');
mkdirSync(outDir, { recursive: true });

await Promise.all([
  build({
    entryPoints: [resolve('electron/main.ts')],
    outfile: resolve(outDir, 'main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron'],
    sourcemap: true,
  }),
  build({
    entryPoints: [resolve('electron/preload.ts')],
    outfile: resolve(outDir, 'preload.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron'],
    sourcemap: true,
  }),
]);

console.log('[build-electron] Built dist-electron/main.cjs and dist-electron/preload.cjs');
