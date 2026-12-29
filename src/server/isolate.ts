import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const git = (cwd: string, args: string[], input?: string) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 << 20 });

/**
 * `--isolate`: the agent works in a separate Git worktree instead of the files your dev server shows.
 * The worktree starts from HEAD plus your uncommitted changes to tracked files, so the agent sees what
 * you see. Files Git does not track yet are not copied. Nothing is committed and no branch is created.
 */
export function openWorktree(root: string, dir: string, earlierPatch?: string) {
  rmSync(dir, { recursive: true, force: true });
  git(root, ['worktree', 'prune']);
  git(root, ['worktree', 'add', '--detach', dir, 'HEAD']);
  const dirty = git(root, ['diff', 'HEAD', '--binary']);
  if (dirty.trim()) git(dir, ['apply', '--whitespace=nowarn'], dirty);
  git(dir, ['add', '-A']); // the staged state is the starting point; the agent's work is what differs from it
  // A follow-up continues from the changes the agent already proposed.
  if (earlierPatch?.trim()) { try { git(dir, ['apply', '--whitespace=nowarn'], earlierPatch); } catch { /* start clean if it no longer fits */ } }
}

/** Collect what the agent changed as a patch, then remove the worktree. */
export function closeWorktree(root: string, dir: string): string {
  let patch = '';
  try { git(dir, ['add', '-N', '.']); patch = git(dir, ['diff', '--binary']); } finally {
    try { git(root, ['worktree', 'remove', '--force', dir]); } catch { rmSync(dir, { recursive: true, force: true }); git(root, ['worktree', 'prune']); }
  }
  return patch;
}

export const filesIn = (patch: string) => [...new Set([...patch.matchAll(/^diff --git a\/(.+?) b\//gm)].map((m) => m[1]))];

/** Apply a patch to the reviewer's files. All or nothing: returns Git's reason when it does not fit. */
export function applyPatch(root: string, patch: string): string | null {
  try { git(root, ['apply', '--check', '--whitespace=nowarn'], patch); git(root, ['apply', '--whitespace=nowarn'], patch); return null; }
  catch (e: any) { return String(e?.stderr || e?.message || e).trim().slice(0, 400); }
}
