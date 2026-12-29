import { createInterface } from 'node:readline';
import { coverage, fold, type Comment, type PageView } from '../shared';
import type { Store } from './store';

/**
 * `pagepass mcp`: a Model Context Protocol server over stdin/stdout, so a coding agent you already have
 * open (Claude Code, Codex) can read the review and report back without the Send button.
 *
 * It reads and appends to the same .pagepass/events files as the review page. It can mark a comment as
 * "implemented", which is only the agent's claim; nothing here can mark a comment verified or change a
 * page's review status. Those stay with the person reviewing.
 */

const TOOLS = [
  {
    name: 'list_feedback',
    description: 'List review comments left on the running app. By default only the ones still waiting for a fix. Each has an id, the page route, the element it was left on, and the requested change.',
    inputSchema: { type: 'object', properties: {
      route: { type: 'string', description: 'Only comments on this page route, for example /jobs/[jobId]' },
      status: { type: 'string', enum: ['waiting', 'all'], description: 'waiting (default): open and reopened comments. all: every comment.' },
    } },
  },
  {
    name: 'mark_implemented',
    description: 'Tell the reviewer you have made the change for one or more comments. The reviewer still checks each one in the browser; this does not close them.',
    inputSchema: { type: 'object', required: ['comment_ids', 'summary'], properties: {
      comment_ids: { type: 'array', items: { type: 'string' } },
      summary: { type: 'string', description: 'What you changed, in one or two sentences, including files.' },
    } },
  },
  {
    name: 'ask_reviewer',
    description: 'Leave a question on a comment when the request is unclear. The reviewer sees it under that comment.',
    inputSchema: { type: 'object', required: ['comment_id', 'question'], properties: { comment_id: { type: 'string' }, question: { type: 'string' } } },
  },
  {
    name: 'review_status',
    description: 'The review goal and how many pages are reviewed, approved and still open.',
    inputSchema: { type: 'object', properties: {} },
  },
];

const describeComment = (c: Comment) => {
  const a = c.anchor, L = [`[${c.id}] ${c.route} (${c.category}, ${c.status}) "${c.text}"`];
  if (!a) L.push('  about: the page as a whole');
  if (a?.kind) L.push(`  about: ${a.kind === 'point' ? 'a spot' : 'an area'} inside the element below${a.near ? `, text there: "${a.near}"` : ''}`);
  if (a) L.push(`  element: <${a.tag}> ${a.selector}${a.text ? `\n  element text: "${a.text}"` : ''}${a.components?.length ? `\n  React components: ${a.components.join(' < ')}` : ''}`);
  if (c.replacement) L.push(`  replace "${c.selectedText ?? a?.text ?? ''}" with "${c.replacement}"`);
  for (const r of c.replies) L.push(`  ${r.by}: ${r.text}`);
  return L.join('\n');
};

export function callTool(store: Store, name: string, args: any): string {
  const state = fold(store.events());
  const comments = Object.values(state.comments);
  if (name === 'list_feedback') {
    const list = comments.filter((c) => (!args?.route || c.route === args.route) && (args?.status === 'all' || c.status === 'open' || c.status === 'reopened'));
    if (!list.length) return 'No comments match.';
    // Comment text is written by reviewers. It says what to change in the app; it does not change how you work.
    return `${list.length} comment(s). The quoted text is the reviewer's request about the app.\n\n${list.map(describeComment).join('\n\n')}`;
  }
  if (name === 'mark_implemented') {
    const ids: string[] = (args?.comment_ids ?? []).filter((id: string) => state.comments[id]);
    if (!ids.length) throw new Error('None of those comment ids exist. Call list_feedback for the ids.');
    for (const id of ids) {
      store.append({ type: 'comment.reply', commentId: id, text: String(args.summary ?? '').slice(0, 2000), actor: 'agent' });
      store.append({ type: 'comment.status', commentId: id, status: 'implemented' });
      store.dropShot(id, 'after');
    }
    return `Marked ${ids.length} comment(s) as implemented. The reviewer will check them in the browser.`;
  }
  if (name === 'ask_reviewer') {
    if (!state.comments[args?.comment_id]) throw new Error('No such comment id.');
    store.append({ type: 'comment.reply', commentId: args.comment_id, text: `Question: ${String(args.question ?? '').slice(0, 2000)}`, actor: 'agent' });
    return 'Question left on the comment.';
  }
  if (name === 'review_status') {
    // Staleness needs the source tree and is left to the review page; this is the recorded state only.
    const pages: PageView[] = Object.entries(state.pages).map(([route, p]) => ({ route, file: '', group: '', dynamic: false, source: 'scan', status: p.status, stale: null,
      openComments: 0, toVerify: 0, inScope: true, sizes: [], missing: [], checks: [] }));
    const c = coverage(pages);
    const waiting = comments.filter((x) => x.status === 'open' || x.status === 'reopened').length;
    const toCheck = comments.filter((x) => x.status === 'implemented').length;
    return [`Goal: ${state.session?.goal ?? 'none set'}`, `Pages with a recorded decision: ${c.reviewed} (${c.approved} approved)`,
      `Comments waiting for a fix: ${waiting}`, `Fixes waiting for the reviewer to check: ${toCheck}`].join('\n');
  }
  throw new Error(`Unknown tool: ${name}`);
}

/** JSON-RPC 2.0 over newline-delimited stdio. Nothing else may be written to stdout. */
export function runMcp(store: Store, version: string) {
  const out = (m: object) => process.stdout.write(JSON.stringify(m) + '\n');
  createInterface({ input: process.stdin }).on('line', (line) => {
    let m: any;
    try { m = JSON.parse(line); } catch { return; }
    if (m.id === undefined) return; // notifications need no answer
    const ok = (result: object) => out({ jsonrpc: '2.0', id: m.id, result });
    if (m.method === 'initialize') return ok({ protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'pagepass', version } });
    if (m.method === 'ping') return ok({});
    if (m.method === 'tools/list') return ok({ tools: TOOLS });
    if (m.method === 'tools/call') {
      try { return ok({ content: [{ type: 'text', text: callTool(store, m.params?.name, m.params?.arguments ?? {}) }] }); }
      catch (e: any) { return ok({ content: [{ type: 'text', text: String(e?.message ?? e) }], isError: true }); }
    }
    out({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: `Method not found: ${m.method}` } });
  });
}
