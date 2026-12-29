import { render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CATEGORIES, matchRoute, type AgentName, type Anchor, type Category, type Comment, type Coverage, type PageStatus, type PageView, type Session, type Task } from '../shared';
import { describe, locate } from './anchor';
import { CSS_TEXT } from './styles';

interface View {
  project: { name?: string; root: string; target: string; branch: string | null; scanError?: string };
  me: string; agents: Record<AgentName, boolean>; session: Session | null;
  pages: PageView[]; coverage: Coverage; comments: Comment[]; tasks: Task[];
}
interface LogEntry { kind: string; text: string }

const API = '/__pagepass/api';
const post = (path: string, body: unknown) =>
  fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => {
    const j = await r.json();
    if (!r.ok) throw new Error(j.error ?? 'request failed');
    return j as View;
  });

const saved = (k: string, d: boolean) => { try { const v = localStorage.getItem('pagepass:' + k); return v === null ? d : v === '1'; } catch { return d; } };
const save = (k: string, v: boolean) => { try { localStorage.setItem('pagepass:' + k, v ? '1' : '0'); } catch { /* storage blocked: the panel just opens in its default state */ } };

const STATUS_LABEL: Record<string, string> = { unreviewed: 'Not reviewed', reviewed: 'Reviewed', approved: 'Approved', changes: 'Changes requested', blocked: 'Blocked', out_of_scope: 'Out of scope' };
const AGENT_LABEL: Record<AgentName, string> = { claude: 'Claude Code', codex: 'Codex' };
const typing = (e: Event) => e.composedPath().some((n) => n instanceof HTMLElement && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName)));

/** Follows client-side navigation, which never reloads this script. */
function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const t = setInterval(() => setPath((p) => (p === location.pathname ? p : location.pathname)), 300);
    return () => clearInterval(t);
  }, []);
  return path;
}

function App({ host }: { host: HTMLElement }) {
  const [view, setView] = useState<View | null>(null);
  const [left, setLeft] = useState(() => saved('left', true));
  const [right, setRight] = useState(() => saved('right', false));
  const [tab, setTab] = useState<'comments' | 'agents'>('comments');
  const [commenting, setCommenting] = useState(false);
  const [hover, setHover] = useState<Element | null>(null);
  const [draft, setDraft] = useState<{ anchor: Anchor | null; x: number; y: number; selectedText?: string } | null>(null);
  const [toast, setToast] = useState('');
  const [logs, setLogs] = useState<Record<string, LogEntry[]>>({});
  const [, tick] = useState(0);
  const path = usePath();

  const say = (m: string) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? '' : t)), 3200); };
  const act = (p: Promise<View>) => p.then(setView).catch((e) => say(e.message));

  useEffect(() => {
    fetch(API + '/state').then((r) => r.json()).then(setView).catch(() => say('pagepass server is not reachable'));
    const es = new EventSource(API + '/stream');
    es.addEventListener('state', (e) => setView(JSON.parse((e as MessageEvent).data)));
    es.addEventListener('log', (e) => {
      const { taskId, entry } = JSON.parse((e as MessageEvent).data);
      setLogs((l) => ({ ...l, [taskId]: [...(l[taskId] ?? []), entry] }));
    });
    return () => es.close();
  }, []);
  useEffect(() => save('left', left), [left]);
  useEffect(() => save('right', right), [right]);

  const routes = useMemo(() => view?.pages.map((p) => p.route) ?? [], [view]);
  const route = useMemo(() => matchRoute(path, routes), [path, routes]);
  const page = view?.pages.find((p) => p.route === route) ?? null;
  const here = (view?.comments ?? []).filter((c) => c.route === (route ?? path)).sort((a, b) => (a.at < b.at ? -1 : 1));

  // Remember the last real URL seen for a dynamic route, so the page list can open it again.
  useEffect(() => {
    if (page?.dynamic && page.example !== path) void post('/event', { type: 'page.example', route: page.route, url: path }).then(setView).catch(() => {});
  }, [page?.route, path]);

  // Keep pins on their elements while the page scrolls or re-renders.
  useEffect(() => {
    const bump = () => tick((n) => n + 1);
    const t = setInterval(bump, 400);
    addEventListener('scroll', bump, true); addEventListener('resize', bump);
    return () => { clearInterval(t); removeEventListener('scroll', bump, true); removeEventListener('resize', bump); };
  }, []);

  const setStatus = (status: PageStatus, note?: string) => {
    const r = route ?? path;
    const chain = route ? Promise.resolve() : post('/event', { type: 'page.add', route: path }).then(() => {});
    return act(chain.then(() => post('/event', { type: 'page.status', route: r, status, note })));
  };
  const openable = (p: PageView) => (p.dynamic ? p.example : p.route);
  const go = (p: PageView) => { const u = openable(p); if (u) location.assign(u); else say(`${p.route} needs a real example. Open one in the app and it will be remembered.`); };
  const next = () => {
    if (!view) return;
    const todo = view.pages.filter((p) => p.inScope && (p.status === 'unreviewed' || p.stale) && p.route !== route);
    const i = view.pages.findIndex((p) => p.route === route);
    const ordered = [...todo.filter((p) => view.pages.indexOf(p) > i), ...todo.filter((p) => view.pages.indexOf(p) < i)];
    const target = ordered.find(openable);
    if (target) go(target);
    else say(ordered.length ? `${ordered.length} page(s) left, all dynamic routes with no example yet.` : 'Nothing left to review in this scope.');
  };

  // Comment mode: the page must not react to the click that picks an element.
  useEffect(() => {
    if (!commenting) { setHover(null); return; }
    const ours = (e: Event) => e.composedPath().includes(host);
    const stop = (e: Event) => { if (!ours(e)) { e.preventDefault(); e.stopImmediatePropagation(); } };
    const move = (e: MouseEvent) => { if (!ours(e)) setHover(e.target as Element); };
    const pick = (e: MouseEvent) => {
      if (ours(e)) return;
      stop(e);
      const el = e.target as Element;
      const sel = String(getSelection() ?? '').trim();
      setDraft({ anchor: describe(el), x: Math.min(e.clientX, innerWidth - 340), y: Math.min(e.clientY + 12, innerHeight - 300), selectedText: sel ? sel.slice(0, 400) : undefined });
      setCommenting(false);
    };
    // Some designs put text under a click-through layer; while picking, every element must be hittable.
    const hit = document.createElement('style');
    hit.textContent = '*:not(pagepass-root){pointer-events:auto!important;cursor:crosshair!important}';
    document.head.appendChild(hit);
    const swallow = ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'submit', 'dblclick'];
    addEventListener('mousemove', move, true); addEventListener('click', pick, true);
    swallow.forEach((n) => addEventListener(n, stop, true));
    return () => { hit.remove(); removeEventListener('mousemove', move, true); removeEventListener('click', pick, true); swallow.forEach((n) => removeEventListener(n, stop, true)); };
  }, [commenting]);

  // Shortcuts are single keys, so they are ignored while typing or when a modifier is held.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (commenting || draft) { setCommenting(false); setDraft(null); e.stopPropagation(); } return; }
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const run = (f: () => void) => { e.preventDefault(); e.stopImmediatePropagation(); f(); };
      if (k === 'c') run(() => { setDraft(null); setCommenting((v) => !v); });
      else if (k === 'n') run(next);
      else if (k === 'a') run(() => setStatus('approved'));
      else if (k === '[') run(() => setLeft((v) => !v));
      else if (k === ']') run(() => setRight((v) => !v));
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });

  if (!view) return null;
  const c = view.coverage;
  const hr = hover?.getBoundingClientRect();
  const shown = page ? (page.stale ? 'stale' : page.status) : 'unreviewed';

  return (
    <>
      {left && <Pages view={view} route={route} go={go} close={() => setLeft(false)} act={act} />}
      {right && (
        <aside class="dock right" aria-label="Comments and agents">
          <div class="tabs">
            <button class={tab === 'comments' ? 'on' : ''} onClick={() => setTab('comments')}>This page ({here.length})</button>
            <button class={tab === 'agents' ? 'on' : ''} onClick={() => setTab('agents')}>Agents ({view.tasks.filter((t) => ['queued', 'running', 'needs_reply'].includes(t.status)).length})</button>
            <button class="ghost" style="flex:none" aria-label="Close panel" onClick={() => setRight(false)}>✕</button>
          </div>
          {tab === 'comments'
            ? <Comments view={view} page={page} comments={here} act={act} say={say} />
            : <Agents view={view} logs={logs} setLogs={setLogs} act={act} />}
        </aside>
      )}

      {commenting && hr && <><div class="hl" style={{ left: hr.left + 'px', top: hr.top + 'px', width: hr.width + 'px', height: hr.height + 'px' }} />
        <div class="hltag" style={{ left: hr.left + 'px', top: Math.max(0, hr.top - 20) + 'px' }}>{hover!.tagName.toLowerCase()}</div></>}

      {here.map((cm, i) => {
        if (!cm.anchor || ['verified', 'rejected', 'deferred'].includes(cm.status)) return null;
        const el = locate(cm.anchor);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight || !r.width) return null;
        return <button class={'pin ' + cm.status} title={cm.text} aria-label={`Comment ${i + 1}: ${cm.text}`}
          style={{ left: Math.min(innerWidth - 24, r.right - 11) + 'px', top: Math.max(0, r.top - 11) + 'px' }}
          onClick={() => { setRight(true); setTab('comments'); }}>{i + 1}</button>;
      })}

      {draft && <Composer draft={draft} cancel={() => setDraft(null)} submit={(d, more) => {
        const r = route ?? path;
        const chain = route ? Promise.resolve() : post('/event', { type: 'page.add', route: path }).then(() => {});
        act(chain.then(() => post('/event', { type: 'comment.add', commentId: 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), route: r, url: path, anchor: draft.anchor, selectedText: draft.selectedText, ...d })));
        setDraft(null);
        if (more) setCommenting(true); else { setRight(true); setTab('comments'); } // adding another: keep the page clear
      }} />}

      {toast && <div class="toast" role="status">{toast}</div>}

      <nav class="bar" aria-label="pagepass">
        <button class={left ? 'on' : ''} onClick={() => setLeft(!left)} title="Pages  [">Pages</button>
        <span class="cov" title="Reviewed pages out of pages in scope. Changed and blocked pages do not count."><b>{c.reviewed}/{c.required}</b> reviewed · <b>{c.approved}</b> approved</span>
        <span class="sep" />
        <span class={'dot ' + shown} title={page?.stale ? 'Source changed since the last review' : STATUS_LABEL[page?.status ?? 'unreviewed']} />
        <span class="route" title={route ?? path}>{route ?? path}</span>
        <button class={commenting ? 'on' : ''} onClick={() => { setDraft(null); setCommenting(!commenting); }}>Comment <kbd>C</kbd></button>
        <button onClick={() => setStatus('approved')}>Approve <kbd>A</kbd></button>
        <StatusMenu setStatus={setStatus} />
        <button class="primary" onClick={next}>Next <kbd style="background:none;color:#cbd5e1;border-color:#4b5563">N</kbd></button>
        <span class="sep" />
        <button class={right ? 'on' : ''} onClick={() => setRight(!right)} title="Comments and agents  ]">
          Notes{c.toVerify ? ` · ${c.toVerify} to check` : c.openComments ? ` · ${c.openComments}` : ''}
        </button>
      </nav>
    </>
  );
}

function StatusMenu({ setStatus }: { setStatus: (s: PageStatus, note?: string) => void }) {
  const [open, setOpen] = useState(false);
  const pick = (s: PageStatus, ask?: string) => () => {
    setOpen(false);
    if (!ask) return setStatus(s);
    const note = prompt(ask);
    if (note !== null) setStatus(s, note || undefined);
  };
  return (
    <span class="menu">
      <button aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>More</button>
      {open && <div class="pop" role="menu">
        <button role="menuitem" onClick={pick('reviewed')}>Reviewed, no decision yet</button>
        <button role="menuitem" onClick={pick('changes')}>Changes requested</button>
        <button role="menuitem" onClick={pick('blocked', 'Why can this page not be reviewed?')}>Blocked…</button>
        <button role="menuitem" onClick={pick('out_of_scope')}>Out of scope</button>
        <button role="menuitem" onClick={pick('unreviewed')}>Reset to not reviewed</button>
      </div>}
    </span>
  );
}

type Filter = 'all' | 'todo' | 'stale' | 'feedback';

function Pages({ view, route, go, close, act }: { view: View; route: string | null; go: (p: PageView) => void; close: () => void; act: (p: Promise<View>) => void }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState(!view.session);
  const [goal, setGoal] = useState(view.session?.goal ?? '');
  const [scope, setScope] = useState(view.session?.scope ?? '');
  const c = view.coverage;
  const groups = [...new Set(view.pages.map((p) => p.group))];
  const list = view.pages.filter((p) => p.inScope).filter((p) =>
    filter === 'all' ? true : filter === 'todo' ? p.status === 'unreviewed' : filter === 'stale' ? !!p.stale : p.openComments + p.toVerify > 0);
  const pct = (n: number) => (c.required ? (n / c.required) * 100 : 0) + '%';
  const stalePage = view.pages.find((p) => p.route === route && p.stale);

  return (
    <aside class="dock left" aria-label="Pages">
      <header><h2>{view.project.name}</h2><span class="chip">{view.project.branch ?? 'no git'}</span><button class="ghost" aria-label="Close panel" onClick={close}>✕</button></header>
      <div class="goal">
        {editing ? (
          <form onSubmit={(e) => { e.preventDefault(); if (!goal.trim()) return; act(post('/event', { type: 'session.start', sessionId: 's_' + Date.now().toString(36), goal: goal.trim(), scope: scope || null })); setEditing(false); }}>
            <p class="label">What is this review for?</p>
            <textarea value={goal} onInput={(e) => setGoal((e.target as HTMLTextAreaElement).value)} placeholder="For example: polish the layout and copy on every community page before launch" />
            <div style="display:flex;gap:6px;margin-top:6px">
              <select aria-label="Scope" value={scope} onChange={(e) => setScope((e.target as HTMLSelectElement).value)}>
                <option value="">All pages</option>
                {groups.map((g) => <option value={g}>{g} only</option>)}
              </select>
              <button class="primary" type="submit" style="flex:none">Start</button>
            </div>
          </form>
        ) : (
          <>
            <p class="label">Goal{view.session?.scope ? ` · ${view.session.scope} only` : ''}</p>
            <p>{view.session?.goal}</p>
            <div class="meter" role="img" aria-label={`${c.reviewed} of ${c.required} reviewed`}>
              <i style={{ width: pct(c.approved), background: 'var(--ok)' }} /><i style={{ width: pct(c.reviewed - c.approved), background: '#94a3b8' }} />
              <i style={{ width: pct(c.stale), background: 'var(--warn)' }} /><i style={{ width: pct(c.blocked), background: 'var(--bad)' }} />
            </div>
            <div class="nums">
              <span><b>{c.reviewed}/{c.required}</b> reviewed</span><span><b>{c.approved}/{c.required}</b> approved</span>
              <span><b>{c.stale}</b> changed since review</span><span><b>{c.blocked}</b> blocked</span>
              <span><b>{c.unreviewed}</b> never reviewed</span><span><b>{c.excluded}</b> out of scope</span>
            </div>
            <div class="acts"><button onClick={() => setEditing(true)}>New goal</button><a href={API + '/export'} target="_blank" rel="noreferrer"><button>Export Markdown</button></a></div>
          </>
        )}
      </div>
      {view.project.scanError && <div class="warnbox">{view.project.scanError}</div>}
      {stalePage?.stale && <div class="warnbox">This page was {STATUS_LABEL[stalePage.status].toLowerCase()} before, and files it uses have changed since:
        {stalePage.stale.unknown ? ' the reviewed commit is not in this checkout, so the change cannot be measured.' : ' ' + stalePage.stale.files.slice(0, 6).join(', ') + (stalePage.stale.files.length > 6 ? ` and ${stalePage.stale.files.length - 6} more` : '')}</div>}
      <div class="filters">
        {(['all', 'todo', 'stale', 'feedback'] as Filter[]).map((f) => <button class={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
          {{ all: 'All', todo: 'Not reviewed', stale: 'Changed', feedback: 'Has feedback' }[f]}</button>)}
      </div>
      <div class="scroll">
        {groups.map((g) => {
          const rows = list.filter((p) => p.group === g);
          if (!rows.length) return null;
          return <section>
            <div class="group"><span>{g}</span><span>{rows.filter((p) => p.status !== 'unreviewed' && !p.stale).length}/{rows.length}</span></div>
            {rows.map((p) => <button class={'row' + (p.route === route ? ' cur' : '')} onClick={() => go(p)} title={p.file || p.route}>
              <span class={'dot ' + (p.stale ? 'stale' : p.status)} aria-label={p.stale ? 'Changed since review' : STATUS_LABEL[p.status]} />
              <span class="r">{p.route}</span>
              <span class="n">{p.toVerify ? `${p.toVerify} to check` : p.openComments ? `${p.openComments} open` : p.dynamic && !p.example ? 'needs example' : ''}</span>
            </button>)}
          </section>;
        })}
        {!list.length && <div class="empty">No pages match this filter.</div>}
      </div>
    </aside>
  );
}

function Composer({ draft, submit, cancel }: { draft: { anchor: Anchor | null; x: number; y: number; selectedText?: string }; submit: (d: { text: string; category: Category; replacement?: string }, more: boolean) => void; cancel: () => void }) {
  const [text, setText] = useState('');
  const [category, setCategory] = useState<Category>(draft.selectedText ? 'content' : 'visual');
  const [replacement, setReplacement] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const ok = text.trim() || replacement.trim();
  const send = (more: boolean) => { if (!ok) return; submit({ text: text.trim() || `Replace text with: ${replacement.trim()}`, category, replacement: replacement.trim() || undefined }, more); };
  const original = draft.selectedText ?? draft.anchor?.text;
  return (
    <form class="composer" style={{ left: Math.max(8, draft.x) + 'px', top: Math.max(8, draft.y) + 'px' }} onSubmit={(e) => { e.preventDefault(); send(false); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(false); } else if (e.key === 'Enter' && e.shiftKey && e.altKey) { e.preventDefault(); send(true); } }}>
      <div class="meta" style="margin:0">{draft.anchor?.components?.[0] ? draft.anchor.components[0] + ' · ' : ''}{draft.anchor?.tag}{original ? ` · "${original.slice(0, 48)}"` : ''}</div>
      <textarea ref={ref} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} placeholder="What should change here?" aria-label="Comment" />
      <div class="cats" role="group" aria-label="Category">
        {CATEGORIES.map((k) => <button type="button" class={category === k ? 'on' : ''} onClick={() => setCategory(k)}>{k}</button>)}
      </div>
      {category === 'content' && original && <input type="text" value={replacement} onInput={(e) => setReplacement((e.target as HTMLInputElement).value)} placeholder="New wording (optional)" aria-label="New wording" />}
      <div style="display:flex;gap:6px;justify-content:flex-end">
        <button type="button" class="ghost" onClick={cancel}>Cancel</button>
        <button type="button" disabled={!ok} onClick={() => send(true)}>Save and add another</button>
        <button type="submit" class="primary" disabled={!ok}>Save</button>
      </div>
    </form>
  );
}

function Comments({ view, page, comments, act, say }: { view: View; page: PageView | null; comments: Comment[]; act: (p: Promise<View>) => void; say: (m: string) => void }) {
  const sendable = comments.filter((c) => ['open', 'reopened'].includes(c.status));
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const installed = (Object.keys(view.agents) as AgentName[]).filter((a) => view.agents[a]);
  const [agent, setAgent] = useState<AgentName>(installed[0] ?? 'claude');
  const chosen = sendable.filter((c) => !skip.has(c.id));
  const status = (id: string, s: string) => act(post('/event', { type: 'comment.status', commentId: id, status: s }));
  const reopen = (id: string) => {
    const why = prompt('What is still wrong?');
    if (why === null) return;
    act((why.trim() ? post('/event', { type: 'comment.reply', commentId: id, text: why.trim() }) : Promise.resolve(view)).then(() => post('/event', { type: 'comment.status', commentId: id, status: 'reopened' })));
  };
  const copy = () => {
    const text = chosen.map((c, i) => `${i + 1}. (${c.category}) ${c.text}\n   page: ${c.url}${c.anchor ? `\n   element: ${c.anchor.selector}${c.anchor.text ? `\n   text: "${c.anchor.text}"` : ''}${c.anchor.components?.length ? `\n   component: ${c.anchor.components.join(' < ')}` : ''}` : ''}${c.replacement ? `\n   replace "${c.selectedText ?? c.anchor?.text ?? ''}" with "${c.replacement}"` : ''}`).join('\n\n');
    navigator.clipboard.writeText(`Feedback on ${page?.route ?? location.pathname}${page?.file ? ` (${page.file})` : ''}:\n\n${text}`).then(() => say('Copied. Paste it into any agent.'), () => say('Could not copy to the clipboard.'));
  };
  return (
    <>
      <div class="scroll">
        {!comments.length && <div class="empty">No comments on this page yet.<br />Press <kbd>C</kbd>, then click anything on the page.</div>}
        {comments.map((c, i) => {
          const detached = c.anchor && !locate(c.anchor);
          const task = view.tasks.find((t) => t.id === c.taskId);
          return <div class="card">
            <div class="top">
              {sendable.includes(c) && <input type="checkbox" aria-label="Include when sending" checked={!skip.has(c.id)} onChange={() => setSkip((s) => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n; })} />}
              <span class="num">{i + 1}</span><span class="chip">{c.category}</span><span class={'chip ' + c.status}>{c.status === 'implemented' ? 'agent says done' : c.status}</span>
            </div>
            <p>{c.text}</p>
            {c.replacement && <div class="meta">"{c.selectedText ?? c.anchor?.text}" → "{c.replacement}"</div>}
            <div class="meta">{c.author}{c.anchor?.components?.[0] ? ` · ${c.anchor.components[0]}` : ''}{detached ? ' · element not found on this page now' : ''}</div>
            {c.replies.map((r) => <div class="reply"><b>{r.by}</b> {r.text}</div>)}
            {c.status === 'implemented' && task?.summary && <div class="reply"><b>{AGENT_LABEL[task.agent]}</b> {task.summary.slice(0, 400)}</div>}
            <div class="acts">
              {c.status === 'implemented' && <><button class="primary" onClick={() => status(c.id, 'verified')}>Looks right</button><button onClick={() => reopen(c.id)}>Still wrong</button></>}
              {c.status === 'verified' && <button onClick={() => reopen(c.id)}>Reopen</button>}
              {['open', 'reopened'].includes(c.status) && <><button onClick={() => status(c.id, 'deferred')}>Later</button><button onClick={() => status(c.id, 'rejected')}>Drop</button></>}
              {['deferred', 'rejected'].includes(c.status) && <button onClick={() => status(c.id, 'open')}>Restore</button>}
            </div>
          </div>;
        })}
      </div>
      {sendable.length > 0 && <div class="foot">
        {installed.length > 0 ? <>
          <button class="primary" style="flex:1" disabled={!chosen.length} onClick={() => act(post('/task', { commentIds: chosen.map((c) => c.id), agent }).then((v) => { say(`Sent to ${AGENT_LABEL[agent]}. Keep reviewing; it will show up under Agents.`); return v; }))}>Send {chosen.length} to</button>
          <select aria-label="Agent" value={agent} onChange={(e) => setAgent((e.target as HTMLSelectElement).value as AgentName)}>{installed.map((a) => <option value={a}>{AGENT_LABEL[a]}</option>)}</select>
        </> : <span class="meta" style="flex:1;margin:0">No agent CLI found (claude or codex).</span>}
        <button disabled={!chosen.length} onClick={copy}>Copy</button>
      </div>}
    </>
  );
}

function Agents({ view, logs, setLogs, act }: { view: View; logs: Record<string, LogEntry[]>; setLogs: (f: (l: Record<string, LogEntry[]>) => Record<string, LogEntry[]>) => void; act: (p: Promise<View>) => void }) {
  const [open, setOpen] = useState<string | null>(view.tasks.find((t) => ['running', 'needs_reply'].includes(t.status))?.id ?? view.tasks[0]?.id ?? null);
  const [reply, setReply] = useState('');
  const feed = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    fetch(`${API}/task/${open}/log`).then((r) => r.json()).then((entries) => setLogs((l) => ({ ...l, [open]: entries }))).catch(() => {});
  }, [open]);
  useEffect(() => { if (feed.current) feed.current.scrollTop = feed.current.scrollHeight; }, [logs, open]);
  if (!view.tasks.length) return <div class="empty">Nothing has been sent to an agent yet.<br />Comments you send run one at a time in this repository while you keep reviewing.</div>;
  return (
    <div class="scroll">
      <div class="warnbox">Agents edit the same files your dev server is showing, so pages may hot reload while you review.</div>
      {view.tasks.map((t) => {
        const isOpen = open === t.id;
        return <div class="card">
          <div class="top" style="cursor:pointer" onClick={() => setOpen(isOpen ? null : t.id)}>
            <span class={'chip ' + t.status}>{{ queued: 'queued', running: 'working', needs_reply: 'has a question', done: 'done, check it', failed: 'failed', cancelled: 'cancelled' }[t.status]}</span>
            <b style="flex:1;font:12px ui-monospace,monospace;overflow:hidden;text-overflow:ellipsis">{t.route}</b>
            <span class="meta" style="margin:0">{AGENT_LABEL[t.agent]} · {t.commentIds.length}</span>
          </div>
          {isOpen && <>
            {t.question && t.status === 'needs_reply' && <div class="warnbox" style="margin:8px 0">{t.question}</div>}
            {t.summary && t.status !== 'needs_reply' && <p>{t.summary}</p>}
            {!!t.files?.length && <div class="meta">Changed: {t.files.join(', ')}</div>}
            <div class="feed" ref={feed}>{(logs[t.id] ?? []).map((e) => <div class={e.kind}>{e.kind === 'tool' ? '› ' : e.kind === 'you' ? 'you: ' : ''}{e.text}</div>)}{!(logs[t.id] ?? []).length && <div class="tool">No output yet.</div>}</div>
            {['needs_reply', 'done', 'failed', 'cancelled'].includes(t.status) && <form style="display:flex;gap:6px;margin-top:8px" onSubmit={(e) => { e.preventDefault(); if (!reply.trim()) return; act(post('/task/reply', { taskId: t.id, text: reply.trim() })); setReply(''); }}>
              <input type="text" value={reply} onInput={(e) => setReply((e.target as HTMLInputElement).value)} placeholder={t.status === 'needs_reply' ? 'Answer the question' : 'Follow up with this agent'} aria-label="Message to agent" />
              <button class="primary" type="submit" style="flex:none">Send</button>
            </form>}
            <div class="acts">
              {['queued', 'running'].includes(t.status) && <button onClick={() => act(post('/task/cancel', { taskId: t.id }))}>Cancel</button>}
              {['failed', 'cancelled'].includes(t.status) && <button onClick={() => act(post('/task/retry', { taskId: t.id }))}>Retry</button>}
              {t.status === 'done' && <button onClick={() => location.assign(view.pages.find((p) => p.route === t.route)?.example ?? t.route)}>Open page to check</button>}
            </div>
          </>}
        </div>;
      })}
    </div>
  );
}

if (window.top === window && !document.querySelector('pagepass-root')) {
  const host = document.createElement('pagepass-root');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = CSS_TEXT;
  const mount = document.createElement('div');
  shadow.append(style, mount);
  const attach = () => { document.documentElement.appendChild(host); render(<App host={host} />, mount); };
  if (document.body) attach(); else addEventListener('DOMContentLoaded', attach);
  // Frameworks that replace <body> on navigation can drop the host; put it back.
  setInterval(() => { if (!host.isConnected) document.documentElement.appendChild(host); }, 1000);
}
