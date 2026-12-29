import { build } from 'esbuild';
import { chmodSync } from 'node:fs';

await build({
  entryPoints: ['src/client/main.tsx'], outfile: 'dist/client.js', bundle: true,
  format: 'iife', minify: true, target: 'es2020', jsx: 'automatic', jsxImportSource: 'preact',
});
await build({
  entryPoints: ['src/server/cli.ts'], outfile: 'dist/cli.js', bundle: true,
  platform: 'node', format: 'esm', target: 'node20', external: ['next-list'],
  banner: { js: '#!/usr/bin/env node' },
});
chmodSync('dist/cli.js', 0o755);
