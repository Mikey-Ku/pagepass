import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import type { InventoryPage, Revision, Stale } from '../shared';

const require = createRequire(import.meta.url);

export function git(root: string, args: string[]): string | null {
  try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }).trim(); }
  catch { return null; }
}

/** Static route discovery for Next.js App Router. Reads files only; never runs project scripts. */
/** `prefix` is the app folder's path inside the repository, so file paths come out repository-relative. */
export function scanPages(root: string, prefix = ''): { pages: InventoryPage[]; appDir: string | null; error?: string } {
  try {
    const { scan } = require('next-list') as { scan: (o: { dir: string }) => any };
    const r = scan({ dir: root });
    const pages: InventoryPage[] = r.pages.map((p: any) => ({
      route: p.url, file: join(prefix, p.file), dynamic: p.url.includes('['), source: 'scan' as const,
      group: p.groups?.[0] ?? (p.url.split('/').filter(Boolean)[0] || 'root'),
    }));
    return { pages, appDir: join(prefix, r.appDir) };
  } catch (e: any) {
    return { pages: [], appDir: null, error: e?.code === 'NO_APP_DIR' ? 'No Next.js app/ directory found. Pages you visit can still be added by hand.' : String(e?.message ?? e) };
  }
}

const EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.css', '.scss', '.json'];
const IMPORT_RE = /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)['"]([^'"\n]+)['"]/g;
const UI_FILES = ['layout', 'template', 'loading', 'error', 'not-found'];

/**
 * Finds the local files a page depends on: the page, the layouts above it, and everything they import.
 * It follows static import strings only. Anything it cannot resolve (packages, computed imports) is
 * ignored, so the result is a lower bound and callers must word it as "possibly affected".
 */
export class Closures {
  private aliases: [string, string][] = [];
  private imports = new Map<string, string[]>();
  private closures = new Map<string, string[]>();
  private hashes = new Map<string, string>();

  constructor(private root: string, private appDir: string | null, configDir: string = root) {
    for (const cfg of ['tsconfig.json', 'jsconfig.json']) {
      const p = join(configDir, cfg);
      if (!existsSync(p)) continue;
      try {
        const json = JSON.parse(readFileSync(p, 'utf8').replace(/("(?:\\.|[^"\\])*")|\/\/.*$|\/\*[\s\S]*?\*\//gm, '$1').replace(/,(\s*[}\]])/g, '$1'));
        const base = resolve(configDir, json.compilerOptions?.baseUrl ?? '.');
        for (const [k, v] of Object.entries<string[]>(json.compilerOptions?.paths ?? {})) {
          if (v[0]) this.aliases.push([k.replace(/\*$/, ''), resolve(base, v[0].replace(/\*$/, ''))]);
        }
      } catch { /* unreadable tsconfig: fall back to relative imports only */ }
      break;
    }
  }

  private resolveImport(from: string, spec: string): string | null {
    let base: string | null = null;
    if (spec.startsWith('.')) base = resolve(dirname(from), spec);
    else for (const [prefix, target] of this.aliases) if (spec.startsWith(prefix)) { base = join(target, spec.slice(prefix.length)); break; }
    if (!base) return null;
    for (const e of EXT) { const f = base + e; if (isFile(f)) return f; }
    for (const e of EXT.slice(1)) { const f = join(base, 'index' + e); if (isFile(f)) return f; }
    return null;
  }

  private importsOf(abs: string): string[] {
    let out = this.imports.get(abs);
    if (out) return out;
    out = [];
    if (/\.(tsx?|jsx?|mjs|css|scss)$/.test(abs)) {
      let src = '';
      try { src = readFileSync(abs, 'utf8'); } catch { /* deleted mid-scan */ }
      for (const m of src.matchAll(IMPORT_RE)) { const r = this.resolveImport(abs, m[1]); if (r) out.push(r); }
      if (/\.s?css$/.test(abs)) for (const m of src.matchAll(/@import\s+['"]([^'"]+)['"]/g)) { const r = this.resolveImport(abs, m[1].startsWith('.') ? m[1] : './' + m[1]); if (r) out.push(r); }
    }
    this.imports.set(abs, out);
    return out;
  }

  /** Repo-relative paths of every local file the page can pull in. */
  of(pageFile: string): string[] {
    let out = this.closures.get(pageFile);
    if (out) return out;
    const start = [resolve(this.root, pageFile)];
    if (this.appDir) {
      const stop = resolve(this.root, this.appDir);
      for (let d = dirname(start[0]); d.startsWith(stop); d = dirname(d)) {
        for (const n of UI_FILES) for (const e of ['.tsx', '.jsx', '.ts', '.js']) { const f = join(d, n + e); if (isFile(f)) start.push(f); }
        if (d === stop) break;
      }
    }
    const seen = new Set<string>(), stack = [...start];
    while (stack.length) { const f = stack.pop()!; if (seen.has(f)) continue; seen.add(f); stack.push(...this.importsOf(f)); }
    out = [...seen].map((f) => relative(this.root, f)).sort();
    this.closures.set(pageFile, out);
    return out;
  }

  hash(rel: string): string {
    let h = this.hashes.get(rel);
    if (h === undefined) {
      try { h = createHash('sha1').update(readFileSync(join(this.root, rel))).digest('hex').slice(0, 12); } catch { h = 'missing'; }
      this.hashes.set(rel, h);
    }
    return h;
  }
}

const isFile = (p: string) => { try { return statSync(p).isFile(); } catch { return false; } };

/** Paths with uncommitted changes, repository-relative. Untracked files are included. */
export function changedPaths(root: string): string[] {
  // git() trims its output, so the status columns cannot be cut by position; strip the code instead.
  return (git(root, ['status', '--porcelain', '-uall']) ?? '').split('\n').filter(Boolean)
    .map((l) => l.replace(/^\s*\S+\s+/, '').split(' -> ').pop()!.replace(/^"|"$/g, ''));
}

/** Records what a decision was made against: the commit, plus hashes of closure files that were uncommitted. */
export function revisionFor(root: string, closure: string[], hash: (f: string) => string): Revision {
  const commit = git(root, ['rev-parse', 'HEAD']);
  const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const dirtyNames = new Set(changedPaths(root));
  const dirty: Record<string, string> = {};
  for (const f of closure) if (dirtyNames.has(f)) dirty[f] = hash(f);
  return { commit, branch, dirty };
}

/**
 * Which closure files changed since the decision. Review records under .pagepass are never in a page's
 * closure, so committing review history cannot make a page stale.
 */
export function staleness(root: string, rev: Revision | undefined, closure: string[], hash: (f: string) => string, diffCache: Map<string, Set<string> | null>): Stale | null {
  if (!rev) return null;
  if (!rev.commit) return { files: [], unknown: true };
  let changed = diffCache.get(rev.commit);
  if (changed === undefined) {
    const out = git(root, ['diff', '--name-only', rev.commit, '--']);
    const untracked = git(root, ['ls-files', '--others', '--exclude-standard']);
    changed = out === null ? null : new Set([...out.split('\n'), ...(untracked ?? '').split('\n')].filter(Boolean));
    diffCache.set(rev.commit, changed);
  }
  if (changed === null) return { files: [], unknown: true }; // commit no longer exists here, for example after a rebase
  const files = closure.filter((f) => (f in rev.dirty ? rev.dirty[f] !== hash(f) : changed!.has(f)));
  return files.length ? { files } : null;
}
