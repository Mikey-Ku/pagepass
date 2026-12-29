import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { type Event, type EventInput, newId } from '../shared';

/**
 * Review history lives in <repo>/.pagepass/events/<author>.jsonl: one append-only file per reviewer,
 * so two people adding comments on separate machines never edit the same file and Git merges cleanly.
 * Everything under .pagepass/local is machine-specific (agent logs, screenshots) and is never meant to be committed.
 */
export class Store {
  readonly dir: string;
  readonly author: string;
  private file: string;
  private last = 0;

  constructor(readonly root: string, author: string) {
    this.dir = join(root, '.pagepass');
    this.author = author;
    mkdirSync(join(this.dir, 'events'), { recursive: true });
    mkdirSync(join(this.dir, 'local', 'tasks'), { recursive: true });
    mkdirSync(join(this.dir, 'local', 'shots'), { recursive: true });
    const gi = join(this.dir, '.gitignore');
    if (!existsSync(gi)) writeFileSync(gi, 'local/\n');
    this.file = join(this.dir, 'events', `${slug(author)}.jsonl`);
  }

  events(): Event[] {
    const out: Event[] = [];
    for (const f of readdirSync(join(this.dir, 'events'))) {
      if (!f.endsWith('.jsonl')) continue;
      for (const line of readFileSync(join(this.dir, 'events', f), 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try { out.push(JSON.parse(line)); } catch { /* a half-written last line is skipped, not fatal */ }
      }
    }
    return out;
  }

  append(input: EventInput): Event {
    // History is replayed in timestamp order, so two events written in the same millisecond must not tie.
    this.last = Math.max(Date.now(), this.last + 1);
    const e = { id: newId('ev'), ts: new Date(this.last).toISOString(), author: this.author, ...input } as Event;
    appendFileSync(this.file, JSON.stringify(e) + '\n');
    return e;
  }

  get eventsDir() { return join(this.dir, 'events'); }

  // Screenshots of the commented element, before and after a fix. They stay on this machine.
  shotPath(commentId: string, kind: ShotKind) { return join(this.dir, 'local', 'shots', `${commentId}-${kind}.jpg`); }
  saveShot(commentId: string, kind: ShotKind, data: Buffer) { writeFileSync(this.shotPath(commentId, kind), data); }
  shotTime(commentId: string, kind: ShotKind): number | undefined { try { return Math.round(statSync(this.shotPath(commentId, kind)).mtimeMs); } catch { return undefined; } }
  dropShot(commentId: string, kind: ShotKind) { rmSync(this.shotPath(commentId, kind), { force: true }); }

  // Changes from an isolated agent run, waiting for the reviewer to apply or discard.
  patchPath(taskId: string) { return join(this.dir, 'local', 'patches', `${taskId}.patch`); }
  savePatch(taskId: string, patch: string) { mkdirSync(join(this.dir, 'local', 'patches'), { recursive: true }); writeFileSync(this.patchPath(taskId), patch); }
  patch(taskId: string): string { try { return readFileSync(this.patchPath(taskId), 'utf8'); } catch { return ''; } }
  dropPatch(taskId: string) { rmSync(this.patchPath(taskId), { force: true }); }

  taskLogPath(taskId: string) { return join(this.dir, 'local', 'tasks', `${taskId}.jsonl`); }
  appendTaskLog(taskId: string, entry: object) { appendFileSync(this.taskLogPath(taskId), JSON.stringify(entry) + '\n'); }
  taskLog(taskId: string): object[] {
    const p = this.taskLogPath(taskId);
    if (!existsSync(p)) return [];
    return readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return { kind: 'raw', text: l }; } });
  }
}

export type ShotKind = 'before' | 'after';

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'reviewer';

/** Keep .pagepass out of `git status` without touching any tracked file (uses .git/info/exclude). */
export function excludeLocally(root: string) {
  const p = execFileSync('git', ['rev-parse', '--git-path', 'info/exclude'], { cwd: root, encoding: 'utf8' }).trim();
  const abs = p.startsWith('/') ? p : join(root, p);
  const cur = existsSync(abs) ? readFileSync(abs, 'utf8') : '';
  if (!cur.split('\n').includes('.pagepass/')) appendFileSync(abs, (cur.endsWith('\n') || !cur ? '' : '\n') + '.pagepass/\n');
}
