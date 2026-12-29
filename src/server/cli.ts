import http from 'node:http';
import { existsSync, readFileSync, watch } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ChildProcess } from 'node:child_process';
import { coverage, fold, newId, type AgentName, type EventInput, type InventoryPage, type PageView, type Revision, type Size, type State } from '../shared';
import { Store, excludeLocally } from './store';
import { Closures, changedPaths, git, revisionFor, scanPages, staleness } from './repo';
import { createProxy, PREFIX } from './proxy';
import { available, buildPrompt, run, type LogEntry } from './agents';
import { exportMarkdown } from './export';
import { runMcp } from './mcp';
import { applyPatch, closeWorktree, filesIn, openWorktree } from './isolate';

const VERSION = '0.2.0';

const HELP = `pagepass: review every page of a running web app and hand the feedback to a coding agent

Usage: pagepass [options]        run inside your app's repository, with its dev server already running
       pagepass mcp [options]    let a coding agent you already have open read the review (MCP over stdio)

  --url <url>      where the app runs            (default http://localhost:3000)
  --port <n>       where to open the review      (default 4400)
  --dir <path>     the app folder, where app/ is  (default: current directory)
  --name <name>    your name on comments         (default: git user.name)
  --private        keep .pagepass out of git status on this machine (.git/info/exclude)
  --no-shots       do not take before and after screenshots of commented elements
  --isolate        agents work in a separate Git worktree; you apply their changes yourself
  --export         print the review as Markdown and exit
  -h, --help
`;

function parseArgs(argv: string[]) {
  const o: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === 'mcp' && i === 0) o.mcp = true;
    else if (a === '--private' || a === '--export' || a === '--no-shots' || a === '--isolate') o[a.slice(2)] = true;
    else if (a.startsWith('--') && argv[i + 1] !== undefined) o[a.slice(2)] = argv[++i];
    else { console.error(`Unknown option: ${a}\n\n${HELP}`); process.exit(2); }
  }
  return o;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) { console.log(HELP); process.exit(0); }

// In a monorepo the app (where app/ lives) is a subfolder of the repository. Routes are scanned in
// the app folder; history, git state and agents use the repository root.
const appRoot = resolve(String(args.dir ?? process.cwd()));
const root = git(appRoot, ['rev-parse', '--show-toplevel']) ?? appRoot;
const appPrefix = relative(root, appRoot);
const target = new URL(String(args.url ?? 'http://localhost:3000'));
const port = Number(args.port ?? 4400);
const self = `http://localhost:${port}`;
const author = String(args.name ?? git(root, ['config', 'user.name']) ?? process.env.USER ?? 'reviewer');
if (args.private) excludeLocally(root);
const store = new Store(root, author);

const mcp = !!args.mcp;
const shots = !args['no-shots'];
const isolate = !!args.isolate;
// The MCP server only reads and writes review history; it never needs the page list.
const rescan = (): ReturnType<typeof scanPages> => (mcp ? { pages: [], appDir: null } : scanPages(appRoot, appPrefix));
const freshClosures = () => new Closures(root, scan.appDir, appRoot);
let scan = rescan();
let closures = freshClosures();
const agents: Record<AgentName, boolean> = { claude: false, codex: false };

function inventory(state: State): InventoryPage[] {
  const known = new Set(scan.pages.map((p) => p.route));
  const manual = state.manualPages.filter((m) => !known.has(m.route)).map((m) => ({ route: m.route, file: '', group: m.group ?? 'added by hand', dynamic: false, source: 'manual' as const }));
  return [...scan.pages, ...manual];
}

let closuresAt = Date.now();
function view() {
  // Source files change while you review, so cached hashes and import lists are short-lived.
  if (Date.now() - closuresAt > 3000) { closures = freshClosures(); closuresAt = Date.now(); }
  const state = fold(store.events());
  const diffCache = new Map<string, Set<string> | null>();
  const hash = (f: string) => closures.hash(f);
  const pages: PageView[] = inventory(state).map((p) => {
    const ps = state.pages[p.route] ?? { status: 'unreviewed' as const };
    const cs = Object.values(state.comments).filter((c) => c.route === p.route);
    const decided = ps.status !== 'unreviewed' && ps.status !== 'out_of_scope' && ps.status !== 'blocked';
    // A width only counts while the source it was checked against is unchanged.
    const sizes = decided ? (Object.entries(ps.sizes ?? {}) as [Size, Revision][])
      .filter(([, rev]) => !p.file || !staleness(root, rev, closures.of(p.file), hash, diffCache)).map(([k]) => k) : [];
    return {
      checks: Object.entries(ps.checks ?? {}).map(([name, k]) => ({ name, done: k.done && !(p.file && staleness(root, k.revision, closures.of(p.file), hash, diffCache)) })),
      sizes, missing: decided ? (state.session?.sizes ?? []).filter((x) => !sizes.includes(x)) : [],
      ...p, status: ps.status, by: ps.by, at: ps.at, note: ps.note, example: ps.example,
      stale: decided && p.file ? staleness(root, ps.revision, closures.of(p.file), hash, diffCache) : null,
      openComments: cs.filter((c) => ['open', 'queued', 'reopened'].includes(c.status)).length,
      toVerify: cs.filter((c) => c.status === 'implemented').length,
      inScope: !state.session?.scope || p.group === state.session.scope,
    };
  });
  return {
    project: { name: (appPrefix ? `${root.split('/').pop()}/${appPrefix}` : root.split('/').pop()), root, target: target.origin, branch: git(root, ['rev-parse', '--abbrev-ref', 'HEAD']), scanError: scan.error, shots, isolate },
    me: author, agents, session: state.session, pages, coverage: coverage(pages),
    comments: Object.values(state.comments).map((c) => ({ ...c, shots: { before: store.shotTime(c.id, 'before'), after: store.shotTime(c.id, 'after') } })),
    tasks: Object.values(state.tasks).sort((a, b) => (a.at < b.at ? 1 : -1)),
  };
}

// ---- live updates -------------------------------------------------------------------------------------------
const streams = new Set<http.ServerResponse>();
const send = (event: string, data: unknown) => { for (const r of streams) r.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
const changed = () => send('state', view());

// ---- agent queue: one task at a time, in the app's own working tree ---------------------------------------------
let running: { taskId: string; child: ChildProcess } | null = null;
const pendingReplies = new Map<string, string>();

function record(e: EventInput) { store.append(e); }
function log(taskId: string, entry: LogEntry) { const e = { ...entry, text: entry.text.split(root + '/').join(''), ts: new Date().toISOString() }; store.appendTaskLog(taskId, e); send('log', { taskId, entry: e }); }
const dirtyFiles = () => new Set(changedPaths(root).filter((f) => !f.startsWith('.pagepass/')));

function stopRunning() { running?.child.kill('SIGTERM'); }

async function pump() {
  if (running) return;
  const state = fold(store.events());
  const task = Object.values(state.tasks).filter((t) => t.status === 'queued').sort((a, b) => (a.at < b.at ? -1 : 1))[0];
  if (!task) return;
  const reply = pendingReplies.get(task.id);
  pendingReplies.delete(task.id);
  const comments = task.commentIds.map((id) => state.comments[id]).filter(Boolean);
  const file = scan.pages.find((p) => p.route === task.route)?.file;
  const pageFiles = Object.fromEntries(scan.pages.filter((p) => p.file).map((p) => [p.route, p.file]));
  const prompt = reply ?? buildPrompt({ goal: state.session, route: task.route, file, files: pageFiles, comments });
  const before = dirtyFiles();
  const beforeHash = new Map([...before].map((f) => [f, new Closures(root, null).hash(f)]));
  record({ type: 'task.status', taskId: task.id, status: 'running' });
  changed();
  // Isolated runs get their own worktree; the same path is reused so a follow-up can resume the agent's session.
  const wt = isolate ? join(store.dir, 'local', 'worktrees', task.id) : null;
  if (wt) {
    try { openWorktree(root, wt, store.patch(task.id)); }
    catch (e: any) {
      record({ type: 'task.status', taskId: task.id, status: 'failed', summary: `Could not create a worktree: ${String(e?.stderr || e?.message || e).trim().slice(0, 300)}` });
      changed(); void pump(); return;
    }
  }
  const r = run({ agent: task.agent, cwd: wt ?? root, prompt, resume: reply ? task.agentSession : undefined, onLog: (e) => log(task.id, e) });
  running = { taskId: task.id, child: r.child };
  const result = await r.done;
  running = null;
  closures = freshClosures(); // files changed: drop cached hashes and import lists
  const fresh = new Closures(root, null);
  let patch = '';
  if (wt) { try { patch = closeWorktree(root, wt); } catch (e: any) { log(task.id, { kind: 'error', text: `Could not read the changes: ${String(e?.message ?? e).slice(0, 200)}` }); } }
  const files = wt ? filesIn(patch) : [...dirtyFiles()].filter((f) => !before.has(f) || beforeHash.get(f) !== fresh.hash(f));
  const all = [...new Set([...(task.files ?? []), ...files])];
  const question = /^QUESTION:\s*(.+)$/im.exec(result.summary)?.[1];
  if (result.cancelled) record({ type: 'task.status', taskId: task.id, status: 'cancelled', summary: 'Cancelled.', files: all, agentSession: result.agentSession });
  else if (!result.ok) { log(task.id, { kind: 'error', text: result.summary }); record({ type: 'task.status', taskId: task.id, status: 'failed', summary: result.summary, files: all, agentSession: result.agentSession }); }
  else if (question) record({ type: 'task.status', taskId: task.id, status: 'needs_reply', summary: result.summary, question, files: all, agentSession: result.agentSession });
  else if (wt && patch.trim()) {
    // Nothing has touched the reviewer's files yet. The patch waits until they apply or discard it.
    store.savePatch(task.id, patch);
    record({ type: 'task.status', taskId: task.id, status: 'ready', summary: result.summary, files: all, agentSession: result.agentSession });
  } else {
    record({ type: 'task.status', taskId: task.id, status: 'done', summary: result.summary, files: all, agentSession: result.agentSession });
    // "implemented" is the agent's claim. Only the reviewer can move a comment to verified.
    for (const c of comments) if (fold(store.events()).comments[c.id]?.status === 'queued') record({ type: 'comment.status', commentId: c.id, status: 'implemented' });
  }
  changed();
  void pump();
}

/** A task that was mid-run when pagepass stopped cannot be resumed blindly; mark it so it can be retried. */
function recoverInterrupted() {
  for (const t of Object.values(fold(store.events()).tasks)) {
    if (t.status === 'running') record({ type: 'task.status', taskId: t.id, status: 'failed', summary: 'Interrupted: pagepass stopped while this task was running. Retry to run it again.' });
  }
}

// ---- API ----------------------------------------------------------------------------------------------------
const CLIENT_EVENTS = new Set(['session.start', 'page.status', 'page.example', 'page.check', 'page.add', 'comment.add', 'comment.edit', 'comment.status', 'comment.reply']);

async function body(req: http.IncomingMessage): Promise<any> {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 2_000_000) throw new Error('too large'); }
  return s ? JSON.parse(s) : {};
}
const json = (res: http.ServerResponse, code: number, data: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };

async function api(req: http.IncomingMessage, res: http.ServerResponse, path: string) {
  if (req.method === 'GET' && path === '/client.js') {
    const here = dirname(fileURLToPath(import.meta.url));
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(readFileSync(join(here, 'client.js')));
  }
  const font = /^\/fonts\/(sans|mono)\.woff2$/.exec(path);
  if (req.method === 'GET' && font) {
    res.writeHead(200, { 'content-type': 'font/woff2', 'cache-control': 'max-age=86400' });
    return res.end(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fonts', `${font[1]}.woff2`)));
  }
  const shot = /^\/api\/shot\/([\w-]+)\/(before|after)$/.exec(path);
  if (req.method === 'GET' && shot) {
    const file = store.shotPath(shot[1], shot[2] as 'before' | 'after');
    if (!existsSync(file)) return json(res, 404, { error: 'no screenshot' });
    res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' });
    return res.end(readFileSync(file));
  }
  if (req.method === 'GET' && path === '/api/state') return json(res, 200, view());
  if (req.method === 'GET' && path === '/api/stream') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write(': connected\n\n');
    streams.add(res);
    req.on('close', () => streams.delete(res));
    return;
  }
  if (req.method === 'GET' && path === '/api/export') {
    res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8' });
    return res.end(exportMarkdown(view()));
  }
  const pm = /^\/api\/task\/([\w]+)\/patch$/.exec(path);
  if (req.method === 'GET' && pm) { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); return res.end(store.patch(pm[1])); }
  const m = /^\/api\/task\/([\w]+)\/log$/.exec(path);
  if (req.method === 'GET' && m) return json(res, 200, store.taskLog(m[1]));

  if (req.method !== 'POST') return json(res, 404, { error: 'not found' });
  // Writes can start an agent in this repository, so they are only accepted from the review page itself.
  if (req.headers.origin !== self && req.headers.origin !== `http://127.0.0.1:${port}`) return json(res, 403, { error: 'writes are only accepted from the review page' });
  if (!(req.headers['content-type'] ?? '').includes('application/json')) return json(res, 415, { error: 'JSON only' });
  const b = await body(req);

  if (path === '/api/event') {
    if (!CLIENT_EVENTS.has(b.type)) return json(res, 400, { error: 'unknown event type' });
    if (b.type === 'page.status' || b.type === 'page.check' || b.type === 'comment.add') {
      const file = scan.pages.find((p) => p.route === b.route)?.file;
      b.revision = revisionFor(root, file ? closures.of(file) : [], (f) => closures.hash(f));
    }
    if (b.type === 'comment.status' && b.status === 'reopened') store.dropShot(String(b.commentId), 'after'); // the next fix gets a new picture
    delete b.id; delete b.ts; delete b.author;
    record(b);
  } else if (path === '/api/shot') {
    const kind = b.kind === 'after' ? 'after' : 'before';
    const data = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data ?? ''));
    if (!shots) return json(res, 403, { error: 'screenshots are turned off' });
    if (!data || !/^[\w-]+$/.test(String(b.commentId)) || !fold(store.events()).comments[b.commentId]) return json(res, 400, { error: 'not a screenshot of a known comment' });
    store.saveShot(b.commentId, kind, Buffer.from(data[1], 'base64'));
  } else if (path === '/api/task') {
    const state = fold(store.events());
    const ids: string[] = (b.commentIds ?? []).filter((id: string) => state.comments[id]);
    const agent: AgentName = b.agent === 'codex' ? 'codex' : 'claude';
    if (!ids.length) return json(res, 400, { error: 'no comments selected' });
    if (!agents[agent]) return json(res, 400, { error: `${agent} is not installed on this machine` });
    const taskId = newId('task');
    record({ type: 'task.create', taskId, route: state.comments[ids[0]].route, commentIds: ids, agent });
    for (const id of ids) record({ type: 'comment.status', commentId: id, status: 'queued' });
    void pump();
  } else if (path === '/api/task/reply' || path === '/api/task/retry') {
    const t = fold(store.events()).tasks[b.taskId];
    if (!t) return json(res, 404, { error: 'no such task' });
    if (t.status === 'running' || t.status === 'queued') return json(res, 409, { error: 'task is already active' });
    if (path === '/api/task/reply') {
      if (!String(b.text ?? '').trim()) return json(res, 400, { error: 'empty reply' });
      pendingReplies.set(t.id, String(b.text));
      log(t.id, { kind: 'you', text: String(b.text) });
    }
    for (const id of t.commentIds) { record({ type: 'comment.status', commentId: id, status: 'queued' }); store.dropShot(id, 'after'); }
    record({ type: 'task.status', taskId: t.id, status: 'queued' });
    void pump();
  } else if (path === '/api/task/apply' || path === '/api/task/discard') {
    const t = fold(store.events()).tasks[b.taskId];
    if (!t || t.status !== 'ready') return json(res, 409, { error: 'this task has no changes waiting' });
    if (path === '/api/task/apply') {
      const problem = applyPatch(root, store.patch(t.id));
      if (problem) return json(res, 409, { error: `The changes no longer fit your files, so nothing was applied. ${problem}` });
      record({ type: 'task.status', taskId: t.id, status: 'done', summary: t.summary });
      for (const id of t.commentIds) { record({ type: 'comment.status', commentId: id, status: 'implemented' }); store.dropShot(id, 'after'); }
      closures = freshClosures();
    } else {
      record({ type: 'task.status', taskId: t.id, status: 'cancelled', summary: 'Changes discarded. Your files were not touched.' });
      for (const id of t.commentIds) record({ type: 'comment.status', commentId: id, status: 'open' });
    }
    store.dropPatch(t.id);
  } else if (path === '/api/task/cancel') {
    const r = running as { taskId: string; child: ChildProcess } | null;
    if (r && r.taskId === b.taskId) r.child.kill('SIGTERM');
    else if (fold(store.events()).tasks[b.taskId]?.status === 'queued') record({ type: 'task.status', taskId: b.taskId, status: 'cancelled', summary: 'Cancelled before it started.' });
  } else if (path === '/api/rescan') {
    scan = rescan();
    closures = freshClosures();
  } else return json(res, 404, { error: 'not found' });

  const v = view();
  send('state', v);
  json(res, 200, v);
}

// ---- start --------------------------------------------------------------------------------------------------
if (args.export) { process.stdout.write(exportMarkdown(view())); process.exit(0); }
if (mcp) runMcp(store, VERSION);

const proxy = createProxy(target, () => self);
const server = http.createServer((req, res) => {
  const url = req.url ?? '/';
  if (url.startsWith(PREFIX + '/')) {
    api(req, res, url.slice(PREFIX.length).split('?')[0]).catch((e) => json(res, 500, { error: String(e?.message ?? e) }));
  } else proxy.web(req, res);
});
server.on('upgrade', proxy.upgrade);
server.on('error', (e: any) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Try --port ${port + 1}.` : e.message); process.exit(1); });

if (!mcp) {
recoverInterrupted();
server.listen(port, '127.0.0.1', () => {
  agents.claude = available('claude');
  agents.codex = available('codex');
  const c = view().coverage;
  console.log(`\n  pagepass  ${appRoot}`);
  console.log(`  app       ${target.origin}`);
  console.log(`  pages     ${scan.pages.length} found${scan.error ? `  (${scan.error})` : ''}, ${c.reviewed}/${c.required} reviewed`);
  console.log(`  agents    ${(['claude', 'codex'] as const).map((a) => `${a} ${agents[a] ? 'ready' : 'not installed'}`).join(', ')}`);
  console.log(`  history   ${existsSync(join(root, '.pagepass')) ? '.pagepass/events/' : ''}  (signed as ${author})`);
  console.log(`\n  Review at ${self}\n`);
  void pump();
});
// Reload the page list when the reviewer comes back after files changed.
setInterval(() => { const n = rescan(); if (JSON.stringify(n.pages) !== JSON.stringify(scan.pages)) { scan = n; closures = freshClosures(); changed(); } }, 15000).unref();
// History can change from outside this process: a git pull, or an agent writing through `pagepass mcp`.
let nudge: NodeJS.Timeout | undefined;
try { watch(store.eventsDir, () => { clearTimeout(nudge); nudge = setTimeout(changed, 150); }).unref(); } catch { /* no file watching here: the page still updates on its own actions */ }
process.on('SIGINT', () => { stopRunning(); process.exit(0); });
}
