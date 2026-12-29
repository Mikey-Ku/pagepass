// Measures three things on the demo app and writes docs/results.json and docs/results.md.
// Run with the demo on :3100 and pagepass on :4400 (see README, "Use it"):  node scripts/measure.mjs
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const DIRECT = process.env.DIRECT ?? 'http://localhost:3100';
const PROXIED = process.env.PROXIED ?? 'http://localhost:4400';
const N = Number(process.env.N ?? 200);
const PATHS = ['/', '/catalog', '/events', '/account', '/catalog/tide-tables'];

const time = async (base, path) => { const t = performance.now(); const r = await fetch(base + path); await r.arrayBuffer(); if (!r.ok) throw new Error(`${base}${path} -> ${r.status}`); return performance.now() - t; };
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const round = (n) => Math.round(n * 10) / 10;

// 1. What the proxy adds to a page request. Requests alternate, so drift in the dev server hits both sides.
for (const p of PATHS) { await time(DIRECT, p); await time(PROXIED, p); } // warm up: let Next compile each page
const direct = [], proxied = [];
for (let i = 0; i < N; i++) { const p = PATHS[i % PATHS.length]; direct.push(await time(DIRECT, p)); proxied.push(await time(PROXIED, p)); }

// 2. Size of the script added to each page.
const client = readFileSync('dist/client.js');

// 3. Pages found by the scan against page files on disk.
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const onDisk = walk('examples/demo/app').filter((f) => /\/page\.(tsx|jsx|ts|js)$/.test(f)).length;
const found = createRequire(import.meta.url)('next-list').scan({ dir: 'examples/demo' }).pages.length;

const results = {
  measuredAt: new Date().toISOString(), node: process.version, command: 'node scripts/measure.mjs',
  proxy: { requests: N, pages: PATHS, app: 'examples/demo under `next dev`, same machine',
    directMs: { median: round(pct(direct, 0.5)), p95: round(pct(direct, 0.95)) },
    throughPagepassMs: { median: round(pct(proxied, 0.5)), p95: round(pct(proxied, 0.95)) },
    addedMedianMs: round(pct(proxied, 0.5) - pct(direct, 0.5)) },
  clientScript: { bytes: client.length, gzipBytes: gzipSync(client).length },
  discovery: { app: 'examples/demo', pageFilesOnDisk: onDisk, pagesFound: found },
};
writeFileSync('docs/results.json', JSON.stringify(results, null, 2) + '\n');
writeFileSync('docs/results.md', `# Measurements

Written by \`node scripts/measure.mjs\` on ${results.measuredAt.slice(0, 10)} (Node ${process.version}). Numbers are from one machine and the demo app only.

| What | Result | Compared with | Sample |
|---|---|---|---|
| Time for a page request through pagepass (median) | ${results.proxy.throughPagepassMs.median} ms | ${results.proxy.directMs.median} ms straight to the dev server | ${N} requests each, ${PATHS.length} pages |
| Same, 95th percentile | ${results.proxy.throughPagepassMs.p95} ms | ${results.proxy.directMs.p95} ms | same |
| Script added to each page | ${(client.length / 1024).toFixed(1)} kB (${(results.clientScript.gzipBytes / 1024).toFixed(1)} kB gzipped) | 0 without pagepass | 1 file |
| Pages found by the scan | ${found} | ${onDisk} page files on disk | 1 app |
`);
console.log(JSON.stringify(results, null, 2));
