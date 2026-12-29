import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { type Event, type EventInput, newId } from '../shared';

/**
 * Review history lives in <repo>/.pagepass/events/<author>.jsonl: one append-only file per reviewer,
 * so two people adding comments on separate machines never edit the same file and Git merges cleanly.
 * Everything under .pagepass/local is machine-specific (agent logs) and is never meant to be committed.
 */
export class Store {
  readonly dir: string;
  readonly author: string;
  private file: string;

  constructor(readonly root: string, author: string) {
    this.dir = join(root, '.pagepass');
    this.author = author;
    mkdirSync(join(this.dir, 'events'), { recursive: true });
    mkdirSync(join(this.dir, 'local', 'tasks'), { recursive: true });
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
    const e = { id: newId('ev'), ts: new Date().toISOString(), author: this.author, ...input } as Event;
    appendFileSync(this.file, JSON.stringify(e) + '\n');
    return e;
  }

  taskLogPath(taskId: string) { return join(this.dir, 'local', 'tasks', `${taskId}.jsonl`); }
  appendTaskLog(taskId: string, entry: object) { appendFileSync(this.taskLogPath(taskId), JSON.stringify(entry) + '\n'); }
  taskLog(taskId: string): object[] {
    const p = this.taskLogPath(taskId);
    if (!existsSync(p)) return [];
    return readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return { kind: 'raw', text: l }; } });
  }
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'reviewer';

/** Keep .pagepass out of `git status` without touching any tracked file (uses .git/info/exclude). */
export function excludeLocally(root: string) {
  const p = execFileSync('git', ['rev-parse', '--git-path', 'info/exclude'], { cwd: root, encoding: 'utf8' }).trim();
  const abs = p.startsWith('/') ? p : join(root, p);
  const cur = existsSync(abs) ? readFileSync(abs, 'utf8') : '';
  if (!cur.split('\n').includes('.pagepass/')) appendFileSync(abs, (cur.endsWith('\n') || !cur ? '' : '\n') + '.pagepass/\n');
}
