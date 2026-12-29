# Measurements

Written by `node scripts/measure.mjs` on 2026-12-29 (Node v25.8.2). Numbers are from one machine and the demo app only.

| What | Result | Compared with | Sample |
|---|---|---|---|
| Time for a page request through pagepass (median) | 9.3 ms | 9.2 ms straight to the dev server | 200 requests each, 5 pages |
| Same, 95th percentile | 13.1 ms | 12.6 ms | same |
| Script added to each page | 94.6 kB (32.0 kB gzipped) | 0 without pagepass | 1 file |
| Pages found by the scan | 5 | 5 page files on disk | 1 app |
