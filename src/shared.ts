// Types and pure logic shared by the server and the injected client.

export type PageStatus = 'unreviewed' | 'reviewed' | 'approved' | 'changes' | 'blocked' | 'out_of_scope';
export type CommentStatus = 'open' | 'queued' | 'implemented' | 'verified' | 'reopened' | 'rejected' | 'deferred';
// 'ready': an isolated run finished and its changes wait as a patch for the reviewer to apply or discard.
export type TaskStatus = 'queued' | 'running' | 'needs_reply' | 'ready' | 'done' | 'failed' | 'cancelled';
export type AgentName = 'claude' | 'codex';
export const CATEGORIES = ['visual', 'layout', 'content', 'interaction', 'bug'] as const;
export type Category = (typeof CATEGORIES)[number];
/** Screen widths a page can be checked at. A page is checked at the width the browser has when you set its status. */
export type Size = 'desktop' | 'phone';
export const sizeOf = (width: number): Size => (width < 640 ? 'phone' : 'desktop');

export interface InventoryPage {
  route: string;        // route template, for example /guilds/[guildId]
  file: string;         // repo-relative source file
  group: string;        // route group or first segment
  dynamic: boolean;
  source: 'scan' | 'manual';
}

export interface Anchor {
  selector: string;
  tag: string;
  role?: string;
  name?: string;        // accessible name
  text?: string;        // trimmed text snippet
  testId?: string;
  components?: string[]; // nearest React component names, innermost first
  rect?: { x: number; y: number; w: number; h: number };
  viewport?: { w: number; h: number };
  // A comment can also sit on a spot or an area inside the element. Both are fractions of the element's size, so they survive resizing.
  kind?: 'point' | 'area';
  at?: { x: number; y: number };
  box?: { x: number; y: number; w: number; h: number };
  near?: string;        // visible text at the spot or inside the area, to help find it in the code
}

/** What was true about the source when a page status was recorded. */
export interface Revision {
  commit: string | null;
  branch: string | null;
  dirty: Record<string, string>; // files in the page's closure that had uncommitted changes -> content hash
}

interface Base { id: string; ts: string; author: string }
export type Event = Base & (
  | { type: 'session.start'; sessionId: string; goal: string; scope: string | null; sizes?: Size[] }
  | { type: 'page.status'; route: string; status: PageStatus; note?: string; revision: Revision; viewport?: { w: number; h: number } }
  | { type: 'page.example'; route: string; url: string }
  | { type: 'page.check'; route: string; name: string; done: boolean; removed?: boolean; revision: Revision }
  | { type: 'page.add'; route: string; group?: string }
  | { type: 'comment.add'; commentId: string; route: string; url: string; text: string; category: Category;
      anchor: Anchor | null; selectedText?: string; replacement?: string; revision: Revision }
  | { type: 'comment.edit'; commentId: string; text: string }
  | { type: 'comment.status'; commentId: string; status: CommentStatus; note?: string }
  | { type: 'comment.reply'; commentId: string; text: string; actor?: string }
  | { type: 'task.create'; taskId: string; route: string; commentIds: string[]; agent: AgentName }
  | { type: 'task.status'; taskId: string; status: TaskStatus; summary?: string; question?: string;
      files?: string[]; agentSession?: string }
);
export type EventInput = Event extends infer E ? (E extends Event ? Omit<E, 'id' | 'ts' | 'author'> : never) : never;

export interface PageState { status: PageStatus; by?: string; at?: string; note?: string; revision?: Revision; example?: string;
  sizes?: Partial<Record<Size, Revision>>;
  checks?: Record<string, { done: boolean; revision?: Revision; by: string }> } // named states of the page (empty, error, a role) to look at // widths the current status was set at, each with the source it was set against
export interface Comment {
  id: string; route: string; url: string; text: string; category: Category; anchor: Anchor | null;
  selectedText?: string; replacement?: string; author: string; at: string; status: CommentStatus;
  replies: { text: string; by: string; at: string }[]; taskId?: string;
  shots?: { before?: number; after?: number }; // set by the server: when each local screenshot was taken
}
export interface Task {
  id: string; route: string; commentIds: string[]; agent: AgentName; status: TaskStatus; by: string; at: string;
  summary?: string; question?: string; files?: string[]; agentSession?: string;
}
export interface Session { id: string; goal: string; scope: string | null; sizes: Size[]; by: string; at: string }
export interface State {
  session: Session | null;
  pages: Record<string, PageState>;
  manualPages: { route: string; group?: string }[];
  comments: Record<string, Comment>;
  tasks: Record<string, Task>;
}

/** Rebuild current state from the full event history. Order is (ts, id), so every clone gets the same result. */
export function fold(events: Event[]): State {
  const s: State = { session: null, pages: {}, manualPages: [], comments: {}, tasks: {} };
  const sorted = [...events].sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const seen = new Set<string>();
  const page = (r: string) => (s.pages[r] ??= { status: 'unreviewed' });
  for (const e of sorted) {
    if (seen.has(e.id)) continue; // a duplicate import must not apply twice
    seen.add(e.id);
    switch (e.type) {
      case 'session.start': s.session = { id: e.sessionId, goal: e.goal, scope: e.scope, sizes: e.sizes ?? [], by: e.author, at: e.ts }; break;
      case 'page.status': {
        const p = page(e.route);
        const decided = e.status === 'reviewed' || e.status === 'approved' || e.status === 'changes';
        // A different decision starts over; the same decision at another width adds that width.
        const sizes = decided && p.status === e.status ? { ...p.sizes } : {};
        if (decided && e.viewport) sizes[sizeOf(e.viewport.w)] = e.revision;
        Object.assign(p, { status: e.status, by: e.author, at: e.ts, note: e.note, revision: e.revision, sizes });
        break;
      }
      case 'page.example': page(e.route).example = e.url; break;
      case 'page.check': {
        const checks = (page(e.route).checks ??= {});
        if (e.removed) delete checks[e.name]; else checks[e.name] = { done: e.done, revision: e.revision, by: e.author };
        break;
      }
      case 'page.add': if (!s.manualPages.some((p) => p.route === e.route)) s.manualPages.push({ route: e.route, group: e.group }); break;
      case 'comment.add':
        s.comments[e.commentId] = { id: e.commentId, route: e.route, url: e.url, text: e.text, category: e.category,
          anchor: e.anchor, selectedText: e.selectedText, replacement: e.replacement, author: e.author, at: e.ts,
          status: 'open', replies: [] };
        break;
      case 'comment.edit': if (s.comments[e.commentId]) s.comments[e.commentId].text = e.text; break;
      case 'comment.status': if (s.comments[e.commentId]) s.comments[e.commentId].status = e.status; break;
      case 'comment.reply': s.comments[e.commentId]?.replies.push({ text: e.text, by: e.actor ?? e.author, at: e.ts }); break;
      case 'task.create':
        s.tasks[e.taskId] = { id: e.taskId, route: e.route, commentIds: e.commentIds, agent: e.agent, status: 'queued', by: e.author, at: e.ts };
        for (const c of e.commentIds) if (s.comments[c]) s.comments[c].taskId = e.taskId;
        break;
      case 'task.status': {
        const t = s.tasks[e.taskId];
        if (!t) break;
        t.status = e.status;
        if (e.summary !== undefined) t.summary = e.summary;
        t.question = e.question;
        if (e.files) t.files = e.files;
        if (e.agentSession) t.agentSession = e.agentSession;
        break;
      }
    }
  }
  return s;
}

export interface Stale { files: string[]; unknown?: boolean }
export interface PageView extends InventoryPage {
  status: PageStatus; by?: string; at?: string; note?: string; example?: string;
  stale: Stale | null;      // set when the source changed after the last review decision
  openComments: number; toVerify: number; inScope: boolean;
  sizes: Size[];            // widths with a current decision
  missing: Size[];          // widths the goal asks for that have none
  checks: { name: string; done: boolean }[]; // states to look at; done only while the source is unchanged
}
export interface Coverage { required: number; reviewed: number; approved: number; changes: number; blocked: number;
  stale: number; partial: number; unreviewed: number; excluded: number; openComments: number; toVerify: number }

/**
 * Coverage counts only current human decisions. A stale approval, a blocked page, or a page not yet
 * checked at every width the goal asks for and in every state listed for it stays in the required total and does not count as reviewed.
 */
export function coverage(pages: PageView[]): Coverage {
  const c: Coverage = { required: 0, reviewed: 0, approved: 0, changes: 0, blocked: 0, stale: 0, partial: 0, unreviewed: 0, excluded: 0, openComments: 0, toVerify: 0 };
  for (const p of pages) {
    if (!p.inScope) continue;
    if (p.status === 'out_of_scope') { c.excluded++; continue; }
    c.required++;
    c.openComments += p.openComments;
    c.toVerify += p.toVerify;
    if (p.status === 'blocked') { c.blocked++; continue; }
    if (p.status === 'unreviewed') { c.unreviewed++; continue; }
    if (p.stale) { c.stale++; continue; }
    if (p.missing.length || p.checks.some((k) => !k.done)) { c.partial++; continue; }
    c.reviewed++;
    if (p.status === 'approved') c.approved++;
    if (p.status === 'changes') c.changes++;
  }
  return c;
}

/** Match a concrete pathname to a route template. Static segments beat dynamic ones. */
export function matchRoute(pathname: string, routes: string[]): string | null {
  const parts = pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  let best: string | null = null, bestScore = -1;
  for (const r of routes) {
    const rp = r.split('/').filter(Boolean);
    let score = 0, ok = true, i = 0;
    for (; i < rp.length; i++) {
      const seg = rp[i];
      if (/^\[\[?\.\.\./.test(seg)) { if (seg.startsWith('[[') || parts.length > i) { score += 0.1; i = Math.max(parts.length, rp.length); } else ok = false; break; }
      if (i >= parts.length) { ok = false; break; }
      if (seg.startsWith('[')) score += 1; else if (seg === parts[i]) score += 2; else { ok = false; break; }
    }
    if (ok && i < parts.length) ok = false;
    if (ok && score > bestScore) { best = r; bestScore = score; }
  }
  return best;
}

export const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
