import { build } from 'esbuild';
import { chmodSync, copyFileSync, mkdirSync } from 'node:fs';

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

// Fonts for the review bar, served locally by pagepass (SIL Open Font License).
mkdirSync('dist/fonts', { recursive: true });
copyFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'dist/fonts/sans.woff2');
copyFileSync('node_modules/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2', 'dist/fonts/mono.woff2');
