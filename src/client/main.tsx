import { render, type ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CATEGORIES, matchRoute, sizeOf, type AgentName, type Anchor, type Category, type Comment, type Coverage, type PageStatus, type PageView, type Session, type Size, type Task } from '../shared';
import { describe, locate } from './anchor';
import { Icon, Ring } from './icons';
import { capture } from './shots';
import { CSS_TEXT, FONT_FACES } from './styles';

interface View {
  project: { name?: string; root: string; target: string; branch: string | null; scanError?: string; shots: boolean; isolate: boolean };
  me: string; agents: Record<AgentName, boolean>; session: Session | null;
  pages: PageView[]; coverage: Coverage; comments: Comment[]; tasks: Task[];
}
interface LogEntry { kind: string; text: string }
interface Draft { anchor: Anchor; x: number; y: number; selectedText?: string; shot: Promise<string | null> | null }
type Act = (p: Promise<View>) => Promise<void>;
type Tab = 'page' | 'all' | 'agents';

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
const COMMENT_LABEL: Record<string, string> = { open: 'open', queued: 'with agent', implemented: 'check the fix', verified: 'verified', reopened: 'reopened', rejected: 'dropped', deferred: 'later' };
const TASK_LABEL: Record<string, string> = { queued: 'queued', running: 'working', needs_reply: 'has a question', ready: 'changes ready', done: 'done, check it', failed: 'failed', cancelled: 'cancelled' };
const AGENT_LABEL: Record<AgentName, string> = { claude: 'Claude Code', codex: 'Codex' };
const SIZE_LABEL: Record<Size, string> = { desktop: 'desktop width', phone: 'phone width' };
const WAITING = ['open', 'reopened', 'queued', 'implemented'];
const focusOnce = (el: HTMLElement | null) => { if (el && !el.dataset.focused) { el.dataset.focused = '1'; el.focus(); } };
const typing = (e: Event) => e.composedPath().some((n) => n instanceof HTMLElement && (n.isContentEditable || /^(TEXTAREA|SELECT)$/.test(n.tagName) || (n instanceof HTMLInputElement && !/^(checkbox|radio|button)$/.test(n.type))));
const open = (p: PageView) => p.checks.filter((k) => !k.done);
const dotOf = (p: PageView | null) => (!p ? 'unreviewed' : p.stale ? 'stale' : p.status !== 'unreviewed' && p.status !== 'out_of_scope' && (p.missing.length || open(p).length) ? 'partial' : p.status);
const stateOf = (p: PageView | null) => (!p ? STATUS_LABEL.unreviewed : p.stale ? 'Changed since it was reviewed' : p.missing.length ? `${STATUS_LABEL[p.status]}, not yet at ${p.missing.map((s) => SIZE_LABEL[s]).join(' or ')}` : open(p).length ? `${STATUS_LABEL[p.status]}, ${open(p).length} state${open(p).length === 1 ? '' : 's'} still to check` : STATUS_LABEL[p.status]);

/** Follows client-side navigation, which never reloads this script. */
function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const t = setInterval(() => setPath((p) => (p === location.pathname ? p : location.pathname)), 300);
    return () => clearInterval(t);
  }, []);
  return path;
}

/** Close a popover on a click outside it or on Escape. */
function useDismiss(open: boolean, close: () => void, ref: { current: HTMLElement | null }) {
  useEffect(() => {
    if (!open) return;
    const down = (e: Event) => { if (ref.current && !e.composedPath().includes(ref.current)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    addEventListener('pointerdown', down, true); addEventListener('keydown', key, true);
    return () => { removeEventListener('pointerdown', down, true); removeEventListener('keydown', key, true); };
  }, [open]);
}

function App({ host, mount }: { host: HTMLElement; mount: HTMLElement }) {
  const [view, setView] = useState<View | null>(null);
  const [left, setLeft] = useState(() => saved('left', true));
  const [right, setRight] = useState(() => saved('right', false));
  const [tab, setTab] = useState<Tab>('page');
  const [commenting, setCommenting] = useState(false);
  const [hover, setHover] = useState<Element | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toast, setToast] = useState('');
  const [logs, setLogs] = useState<Record<string, LogEntry[]>>({});
  const [flash, setFlash] = useState<string | null>(null);
  const [zoom, setZoom] = useState<Comment | null>(null);
  const [width, setWidth] = useState(innerWidth);
  const [, tick] = useState(0);
  const tried = useRef(new Set<string>());
  const path = usePath();

  const say = (m: string) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? '' : t)), 3400); };
  const act: Act = (p) => p.then(setView).catch((e) => say(e.message));

  useEffect(() => {
    fetch(API + '/state').then((r) => r.json()).then(setView).catch(() => say('pagepass is not reachable. Is it still running?'));
    const es = new EventSource(API + '/stream');
    es.addEventListener('state', (e) => setView(JSON.parse((e as MessageEvent).data)));
    es.addEventListener('log', (e) => {
      const { taskId, entry } = JSON.parse((e as MessageEvent).data);
      setLogs((l) => ({ ...l, [taskId]: [...(l[taskId] ?? []), entry] }));
    });
    return () => es.close();
  }, []);
  // While you pick an element or write a comment the panels step aside, so nothing on the page is covered.
  useEffect(() => { mount.classList.toggle('picking', commenting || !!draft); }, [commenting, draft]);
  useEffect(() => save('left', left), [left]);
  useEffect(() => save('right', right), [right]);

  const routes = useMemo(() => view?.pages.map((p) => p.route) ?? [], [view]);
  const route = useMemo(() => matchRoute(path, routes), [path, routes]);
  const page = view?.pages.find((p) => p.route === route) ?? null;
  const here = (view?.comments ?? []).filter((c) => c.route === (route ?? path)).sort((a, b) => (a.at < b.at ? -1 : 1));
  const size = sizeOf(width);

  // Remember the last real URL seen for a dynamic route, so the page list can open it again.
  useEffect(() => {
    if (page?.dynamic && page.example !== path) void post('/event', { type: 'page.example', route: page.route, url: path }).then(setView).catch(() => {});
  }, [page?.route, path]);

  // Keep pins on their elements while the page scrolls or re-renders.
  useEffect(() => {
    const bump = () => { tick((n) => n + 1); setWidth(innerWidth); };
    const t = setInterval(bump, 400);
    addEventListener('scroll', bump, true); addEventListener('resize', bump);
    return () => { clearInterval(t); removeEventListener('scroll', bump, true); removeEventListener('resize', bump); };
  }, []);

  // Once an agent says a comment is done, take the "after" picture the first time the reviewer sees the element.
  useEffect(() => {
    if (!view?.project.shots) return;
    for (const c of here) {
      if (c.status !== 'implemented') { tried.current.delete(c.id); continue; }
      if (c.shots?.after || !c.shots?.before || !c.anchor || tried.current.has(c.id)) continue;
      if (!locate(c.anchor, true)) continue;
      tried.current.add(c.id);
      setTimeout(async () => {
        const el = locate(c.anchor!, true);
        const data = el && await capture(el);
        if (data) void post('/shot', { commentId: c.id, kind: 'after', data }).then(setView).catch(() => {});
      }, 1500); // let hot reload settle first
    }
  }, [view, route]);

  const ensurePage = () => (route ? Promise.resolve() : post('/event', { type: 'page.add', route: path }).then(() => {}));
  const setStatus = (status: PageStatus, note?: string) =>
    act(ensurePage().then(() => post('/event', { type: 'page.status', route: route ?? path, status, note, viewport: { w: innerWidth, h: innerHeight } })));
  const openable = (p: PageView) => (p.dynamic ? p.example : p.route);
  const go = (p: PageView) => { const u = openable(p); if (u) location.assign(u); else say(`${p.route} needs a real example. Open one in the app and it will be remembered.`); };
  const needs = (p: PageView) => p.inScope && p.status !== 'out_of_scope' && (p.status === 'unreviewed' || !!p.stale || p.missing.includes(size) || open(p).length > 0);
  const next = () => {
    if (!view) return;
    const todo = view.pages.filter((p) => needs(p) && p.route !== route);
    const i = view.pages.findIndex((p) => p.route === route);
    const ordered = [...todo.filter((p) => view.pages.indexOf(p) > i), ...todo.filter((p) => view.pages.indexOf(p) < i)];
    const target = ordered.find(openable);
    if (target) go(target);
    else say(ordered.length ? `${ordered.length} left, all pages with a variable in the address and no example yet.` : 'Nothing left to review in this scope.');
  };
  const approve = () => { void setStatus('approved').then(() => say(`Approved at ${SIZE_LABEL[size]}. Press N for the next page.`)); };
  const showComment = (id: string) => { setRight(true); setTab('page'); setFlash(id); setTimeout(() => setFlash((f) => (f === id ? null : f)), 1400); };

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
      setDraft({ anchor: describe(el), x: Math.min(e.clientX, innerWidth - 360), y: Math.min(e.clientY + 14, innerHeight - 330),
        selectedText: sel ? sel.slice(0, 400) : undefined, shot: view?.project.shots ? capture(el) : null });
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
      if (e.key === 'Escape') { if (zoom || commenting || draft) { setZoom(null); setCommenting(false); setDraft(null); e.stopPropagation(); } return; }
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const run = (f: () => void) => { e.preventDefault(); e.stopImmediatePropagation(); f(); };
      if (k === 'c') run(() => { setDraft(null); setCommenting((v) => !v); });
      else if (k === 'n') run(next);
      else if (k === 'a') run(approve);
      else if (k === '[') run(() => setLeft((v) => !v));
      else if (k === ']') run(() => setRight((v) => !v));
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });

  if (!view) return null;
  const c = view.coverage;
  const hr = hover?.getBoundingClientRect();
  const waitingAll = view.comments.filter((x) => WAITING.includes(x.status));
  const active = view.tasks.filter((t) => ['queued', 'running', 'needs_reply', 'ready'].includes(t.status)).length;

  return (
    <>
      {left && <Pages view={view} route={route} go={go} close={() => setLeft(false)} act={act} needs={needs} />}
      {right && (
        <aside class="dock right" aria-label="Feedback and agents">
          <header>
            <div class="seg" role="tablist">
              <button role="tab" aria-selected={tab === 'page'} class={tab === 'page' ? 'on' : ''} onClick={() => setTab('page')}>This page <span class="ct">{here.length}</span></button>
              <button role="tab" aria-selected={tab === 'all'} class={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>All open <span class="ct">{waitingAll.length}</span></button>
              <button role="tab" aria-selected={tab === 'agents'} class={tab === 'agents' ? 'on' : ''} onClick={() => setTab('agents')}>Agents <span class="ct">{active}</span></button>
            </div>
            <button class="ghost icon" aria-label="Close panel" onClick={() => setRight(false)}><Icon name="x" /></button>
          </header>
          {tab === 'page' && <Comments view={view} page={page} comments={here} act={act} say={say} flash={flash} zoom={setZoom} startComment={() => { setDraft(null); setCommenting(true); }} />}
          {tab === 'all' && <AllOpen view={view} comments={waitingAll} route={route} go={go} act={act} say={say} zoom={setZoom} />}
          {tab === 'agents' && <Agents view={view} logs={logs} setLogs={setLogs} act={act} />}
        </aside>
      )}

      {commenting && <div class="hint" role="status">Click anything on the page to comment on it<kbd>Esc</kbd></div>}
      {commenting && hr && <><div class="hl" style={{ left: hr.left + 'px', top: hr.top + 'px', width: hr.width + 'px', height: hr.height + 'px' }} />
        <div class="hltag" style={{ left: hr.left + 'px', top: Math.max(2, hr.top - 24) + 'px' }}>{hover!.tagName.toLowerCase()}</div></>}

      {here.map((cm, i) => {
        if (!cm.anchor || ['verified', 'rejected', 'deferred'].includes(cm.status)) return null;
        const el = locate(cm.anchor, cm.status === 'implemented');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight || !r.width) return null;
        return <button class={'pin ' + cm.status} aria-label={`Comment ${i + 1}: ${cm.text}`}
          style={{ left: Math.min(innerWidth - 28, r.right - 12) + 'px', top: Math.max(2, r.top - 12) + 'px' }}
          onClick={() => showComment(cm.id)}>{i + 1}</button>;
      })}

      {draft && <Composer draft={draft} cancel={() => setDraft(null)}
        existing={here.filter((x) => x.anchor?.selector === draft.anchor.selector && WAITING.includes(x.status))}
        submit={(d, more) => {
          const commentId = 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          const shot = draft.shot;
          void act(ensurePage().then(() => post('/event', { type: 'comment.add', commentId, route: route ?? path, url: path, anchor: draft.anchor, selectedText: draft.selectedText, ...d })))
            .then(() => shot).then((data) => { if (data) void post('/shot', { commentId, kind: 'before', data }).then(setView).catch(() => {}); });
          setDraft(null);
          if (more) setCommenting(true); else showComment(commentId); // adding another: keep the page clear
        }} />}

      {zoom && <div class="lightbox" role="dialog" aria-label="Before and after" onClick={() => setZoom(null)}>
        <div class="pair">
          {zoom.shots?.before && <figure><figcaption>Before</figcaption><img src={`${API}/shot/${zoom.id}/before?t=${zoom.shots.before}`} alt="The element when the comment was written" /></figure>}
          {zoom.shots?.after && <figure><figcaption>After</figcaption><img src={`${API}/shot/${zoom.id}/after?t=${zoom.shots.after}`} alt="The element after the agent's change" /></figure>}
        </div>
      </div>}

      {toast && <div class="toast" role="status">{toast}</div>}

      <nav class="bar" aria-label="pagepass review bar">
        <button class={'b' + (left ? ' on' : '')} onClick={() => setLeft(!left)} aria-pressed={left} data-tip={`${c.reviewed} of ${c.required} pages reviewed, ${c.approved} approved  [`}>
          <Ring value={c.reviewed} total={c.required} /><span class="cov"><b>{c.reviewed}</b>/{c.required}</span>
        </button>
        <span class="sep" />
        <StatusMenu page={page} label={route ?? path} setStatus={setStatus} />
        <button class={'b' + (commenting ? ' picking' : '')} aria-pressed={commenting} onClick={() => { setDraft(null); setCommenting(!commenting); }}><Icon name="comment" /><span class="lbl">Comment</span><kbd>C</kbd></button>
        <button class="b" onClick={approve}><Icon name="check" /><span class="lbl">Approve</span><kbd>A</kbd></button>
        <button class="b next" onClick={next} data-tip="Next page that needs review"><span class="lbl">Next</span><kbd>N</kbd><Icon name="arrow" /></button>
        <span class="sep" />
        <button class={'b' + (right ? ' on' : '')} onClick={() => setRight(!right)} aria-pressed={right} data-tip="Feedback and agents  ]">
          <Icon name="chat" /><span class="lbl">Feedback</span>
          {c.toVerify ? <span class="count check" aria-label={`${c.toVerify} fixes to check`}>{c.toVerify}</span> : c.openComments ? <span class="count" aria-label={`${c.openComments} open`}>{c.openComments}</span> : null}
        </button>
      </nav>
    </>
  );
}

const CHOICES: { status: PageStatus; title: string; hint: string }[] = [
  { status: 'approved', title: 'Approved', hint: 'Looks right as it is.' },
  { status: 'reviewed', title: 'Reviewed', hint: 'Looked at it, no decision yet.' },
  { status: 'changes', title: 'Changes requested', hint: 'Needs the fixes in the comments.' },
  { status: 'blocked', title: 'Blocked', hint: 'Could not be reviewed. Stays on the to-do list.' },
  { status: 'out_of_scope', title: 'Out of scope', hint: 'Leave this page out of the count.' },
];

function StatusMenu({ page, label, setStatus }: { page: PageView | null; label: string; setStatus: (s: PageStatus, note?: string) => unknown }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [why, setWhy] = useState('');
  const ref = useRef<HTMLSpanElement>(null);
  const close = () => { setOpen(false); setAsking(false); setWhy(''); };
  useDismiss(open, close, ref);
  const pick = (s: PageStatus, note?: string) => { close(); setStatus(s, note); };
  return (
    <span class="menu" ref={ref}>
      <button class={'b where' + (open ? ' on' : '')} aria-haspopup="menu" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} data-tip={open ? undefined : stateOf(page)}>
        <span class={'dot ' + dotOf(page)} /><span class="mono">{label}</span><Icon name="chevron" size={14} />
      </button>
      {open && <div class="pop" role="menu">
        {page?.note && <div class="note plain" style="margin:4px 4px 6px"><span>{STATUS_LABEL[page.status]}: {page.note}</span></div>}
        {CHOICES.map((o) => <button role="menuitem" class={'item' + (page?.status === o.status && !page.stale ? ' cur' : '')} onClick={() => (o.status === 'blocked' ? setAsking(true) : pick(o.status))}>
          <span class={'dot ' + o.status} /><span><b>{o.title}</b><small>{o.hint}</small></span>
        </button>)}
        {asking && <form onSubmit={(e) => { e.preventDefault(); pick('blocked', why.trim() || undefined); }}>
          <input type="text" ref={focusOnce} value={why} onInput={(e) => setWhy((e.target as HTMLInputElement).value)} placeholder="What is in the way? (optional)" aria-label="Why the page is blocked" />
          <button class="primary sm" type="submit">Mark blocked</button>
        </form>}
        <div class="rule" />
        <button role="menuitem" class="item" onClick={() => pick('unreviewed')}><span class="dot" /><span><b>Clear status</b><small>Back to not reviewed.</small></span></button>
      </div>}
    </span>
  );
}

type Filter = 'all' | 'todo' | 'stale' | 'feedback';

function Pages({ view, route, go, close, act, needs }: { view: View; route: string | null; go: (p: PageView) => void; close: () => void; act: Act; needs: (p: PageView) => boolean }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(!view.session);
  const [goal, setGoal] = useState(view.session?.goal ?? '');
  const [scope, setScope] = useState(view.session?.scope ?? '');
  const [phone, setPhone] = useState(view.session?.sizes.includes('phone') ?? false);
  const c = view.coverage;
  const sized = !!view.session?.sizes.length;
  const groups = [...new Set(view.pages.map((p) => p.group))];
  const inScope = view.pages.filter((p) => p.inScope);
  const tests: Record<Filter, (p: PageView) => boolean> = { all: () => true, todo: needs, stale: (p) => !!p.stale, feedback: (p) => p.openComments + p.toVerify > 0 };
  const list = inScope.filter(tests[filter]).filter((p) => !q.trim() || p.route.toLowerCase().includes(q.trim().toLowerCase()));
  const pct = (n: number) => (c.required ? (n / c.required) * 100 : 0) + '%';
  const stalePage = view.pages.find((p) => p.route === route && p.stale);
  const start = (e: Event) => {
    e.preventDefault();
    if (!goal.trim()) return;
    void act(post('/event', { type: 'session.start', sessionId: 's_' + Date.now().toString(36), goal: goal.trim(), scope: scope || null, sizes: phone ? ['desktop', 'phone'] : [] }));
    setEditing(false);
  };

  return (
    <aside class="dock left" aria-label="Pages">
      <header><h2>{view.project.name}</h2><span class="chip mono" title={view.project.branch ?? ''}>{view.project.branch ?? 'no git'}</span><button class="ghost icon" aria-label="Close panel" onClick={close}><Icon name="x" /></button></header>
      <div class="goal">
        {editing ? (
          <form onSubmit={start}>
            <p class="label" style="margin:0">What is this review for?</p>
            <textarea value={goal} onInput={(e) => setGoal((e.target as HTMLTextAreaElement).value)} placeholder="For example: tidy the layout and wording on every applicant page before the pilot" aria-label="Review goal" />
            <label class="check"><input type="checkbox" checked={phone} onChange={(e) => setPhone((e.target as HTMLInputElement).checked)} />Check every page at phone width too</label>
            <div class="rowf">
              <select aria-label="Which pages" value={scope} onChange={(e) => setScope((e.target as HTMLSelectElement).value)}>
                <option value="">All {view.pages.length} pages</option>
                {groups.map((g) => <option value={g}>{g} only ({view.pages.filter((p) => p.group === g).length})</option>)}
              </select>
              {view.session && <button type="button" class="ghost" onClick={() => setEditing(false)}>Cancel</button>}
              <button class="primary" type="submit" disabled={!goal.trim()}>Start</button>
            </div>
          </form>
        ) : (
          <>
            <p class="label">Goal{view.session?.scope ? ` · ${view.session.scope} only` : ''}{sized ? ' · desktop and phone' : ''}</p>
            <p class="text">{view.session?.goal}</p>
            <div class="big"><b>{c.reviewed}</b><span>of {c.required} pages reviewed</span></div>
            <div class="meter" role="img" aria-label={`${c.reviewed} of ${c.required} reviewed, ${c.approved} approved`}>
              <i style={{ width: pct(c.approved), background: 'var(--ok)' }} /><i style={{ width: pct(c.reviewed - c.approved), background: '#7d838c' }} />
              <i style={{ width: pct(c.stale + c.partial), background: '#f08c00' }} /><i style={{ width: pct(c.blocked), background: 'var(--bad)' }} />
            </div>
            <div class="nums">
              <span><i style="background:var(--ok)" /><b>{c.approved}</b> approved</span>
              <span><i style="background:#7d838c" /><b>{c.reviewed - c.approved}</b> reviewed only</span>
              <span><i style="background:#f08c00" /><b>{c.stale}</b> changed since</span>
              {(sized || c.partial > 0) && <span><i style="background:#f08c00" /><b>{c.partial}</b> part checked</span>}
              <span><i style="background:var(--bad)" /><b>{c.blocked}</b> blocked</span>
              <span><i style="background:var(--line-2)" /><b>{c.unreviewed}</b> not reviewed</span>
              {c.excluded > 0 && <span><i style="border:1px dashed var(--faint)" /><b>{c.excluded}</b> out of scope</span>}
            </div>
            <div class="acts">
              <button class="sm" onClick={() => setEditing(true)}><Icon name="target" size={14} />New goal</button>
              <button class="sm" onClick={() => window.open(API + '/export', '_blank', 'noopener')}><Icon name="download" size={14} />Export</button>
            </div>
          </>
        )}
      </div>
      {view.project.scanError && <div class="note"><Icon name="alert" size={15} /><span>{view.project.scanError}</span></div>}
      {stalePage?.stale && <div class="note"><Icon name="alert" size={15} /><span>This page was {STATUS_LABEL[stalePage.status].toLowerCase()}, and files it uses have changed since:
        {stalePage.stale.unknown ? ' the reviewed commit is not in this checkout, so the change cannot be measured.' : ' ' + stalePage.stale.files.slice(0, 5).join(', ') + (stalePage.stale.files.length > 5 ? ` and ${stalePage.stale.files.length - 5} more` : '')}</span></div>}
      <div class="tools">
        <div class="search"><Icon name="search" /><input type="text" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} placeholder="Find a page" aria-label="Find a page" /></div>
        <div class="seg" role="group" aria-label="Filter pages">
          {(['all', 'todo', 'stale', 'feedback'] as Filter[]).map((f) => <button class={filter === f ? 'on' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {{ all: 'All', todo: 'To do', stale: 'Changed', feedback: 'Feedback' }[f]} <span class="ct">{inScope.filter(tests[f]).length}</span></button>)}
        </div>
      </div>
      <div class="scroll">
        {groups.map((g) => {
          const rows = list.filter((p) => p.group === g);
          if (!rows.length) return null;
          return <section>
            <div class="group"><span>{g}</span><span>{rows.filter((p) => !needs(p) && p.status !== 'blocked').length}/{rows.length}</span></div>
            {rows.map((p) => <button class={'row' + (p.route === route ? ' cur' : '')} aria-current={p.route === route ? 'page' : undefined} onClick={() => go(p)} title={`${stateOf(p)}${p.file ? '\n' + p.file : ''}`}>
              <span class={'dot ' + dotOf(p)} />
              <span class="r">{p.route}</span>
              {p.toVerify ? <span class="n hot">{p.toVerify} to check</span> : open(p).length ? <span class="n">{open(p).length} state{open(p).length === 1 ? '' : 's'}</span> : p.openComments ? <span class="n">{p.openComments} open</span> : p.dynamic && !p.example ? <span class="n">no example</span> : null}
              {sized && <span class="sz" aria-label={`Checked at: ${p.sizes.join(', ') || 'no width yet'}`}>
                <span class={p.sizes.includes('desktop') ? 'got' : ''}><Icon name="desktop" size={13} /></span><span class={p.sizes.includes('phone') ? 'got' : ''}><Icon name="phone" size={13} /></span>
              </span>}
            </button>)}
          </section>;
        })}
        {!list.length && <div class="empty"><span class="badge"><Icon name="search" size={18} /></span><b>No pages here</b><span>Nothing matches this filter{q ? ' and search' : ''}.</span></div>}
      </div>
    </aside>
  );
}

function Composer({ draft, existing, submit, cancel }: { draft: Draft; existing: Comment[]; submit: (d: { text: string; category: Category; replacement?: string }, more: boolean) => void; cancel: () => void }) {
  const [text, setText] = useState('');
  const [category, setCategory] = useState<Category>(draft.selectedText ? 'content' : 'visual');
  const [replacement, setReplacement] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const ok = text.trim() || replacement.trim();
  const send = (more: boolean) => { if (!ok) return; submit({ text: text.trim() || `Replace the text with: ${replacement.trim()}`, category, replacement: replacement.trim() || undefined }, more); };
  const original = draft.selectedText ?? draft.anchor.text;
  return (
    <form class="composer" style={{ left: Math.max(8, draft.x) + 'px', top: Math.max(8, draft.y) + 'px' }} onSubmit={(e) => { e.preventDefault(); send(false); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(e.shiftKey); } }}>
      <div class="on-el"><span class="chip mono">{draft.anchor.components?.[0] ?? draft.anchor.tag}</span><span>{original ? `“${original.slice(0, 60)}”` : `<${draft.anchor.tag}>`}</span></div>
      {existing.length > 0 && <div class="note" style="margin:0"><Icon name="alert" size={15} /><span>Already {existing.length === 1 ? 'a comment' : `${existing.length} comments`} on this element: “{existing[0].text.slice(0, 80)}”</span></div>}
      <textarea ref={ref} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} placeholder="What should change here?" aria-label="Comment" />
      <div class="cats" role="group" aria-label="Kind of feedback">
        {CATEGORIES.map((k) => <button type="button" class={category === k ? 'on' : ''} aria-pressed={category === k} onClick={() => setCategory(k)}>{k}</button>)}
      </div>
      {category === 'content' && original && <input type="text" value={replacement} onInput={(e) => setReplacement((e.target as HTMLInputElement).value)} placeholder="New wording (optional)" aria-label="New wording" />}
      <div class="rowf">
        <button type="button" class="ghost sm" onClick={cancel}>Cancel</button><span class="sp" />
        <button type="button" class="sm" disabled={!ok} onClick={() => send(true)} data-tip="Save and pick another element  ⌘⇧↵">Save, add another</button>
        <button type="submit" class="primary sm" disabled={!ok} data-tip="⌘↵">Save</button>
      </div>
    </form>
  );
}

function CommentCard({ c, n, view, act, flash, zoom, pick, children }: { c: Comment; n?: number; view: View; act: Act; flash?: boolean; zoom: (c: Comment) => void; pick?: { on: boolean; toggle: () => void }; children?: ComponentChildren }) {
  const [mode, setMode] = useState<'idle' | 'edit' | 'reopen'>('idle');
  const [text, setText] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (flash) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [flash]);
  const status = (s: string) => act(post('/event', { type: 'comment.status', commentId: c.id, status: s }));
  const task = view.tasks.find((t) => t.id === c.taskId);
  const here = c.url === location.pathname;
  const detached = here && c.anchor && !locate(c.anchor, c.status === 'implemented');
  const done = () => {
    if (mode === 'edit' && text.trim()) void act(post('/event', { type: 'comment.edit', commentId: c.id, text: text.trim() }));
    if (mode === 'reopen') void act((text.trim() ? post('/event', { type: 'comment.reply', commentId: c.id, text: text.trim() }) : Promise.resolve(view)).then(() => post('/event', { type: 'comment.status', commentId: c.id, status: 'reopened' })));
    setMode('idle'); setText('');
  };
  const open = c.status === 'open' || c.status === 'reopened';
  return (
    <div class={'card' + (flash ? ' flash' : '')} ref={ref}>
      <div class="top">
        {pick && <input type="checkbox" aria-label="Include when sending to an agent" checked={pick.on} onChange={pick.toggle} />}
        {n !== undefined && <span class="num">{n}</span>}
        <span class="chip">{c.category}</span><span class={'chip ' + c.status}>{COMMENT_LABEL[c.status]}</span>
        <span class="sp" />
        {open && mode === 'idle' && <button class="ghost sm icon" aria-label="Edit comment" data-tip="Edit" onClick={() => { setText(c.text); setMode('edit'); }}><Icon name="edit" size={14} /></button>}
      </div>
      {mode !== 'edit' && <p>{c.text}</p>}
      {mode !== 'idle' && <form class="inline" onSubmit={(e) => { e.preventDefault(); done(); }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); done(); } }}>
        <textarea ref={focusOnce} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} placeholder={mode === 'reopen' ? 'What is still wrong? (optional)' : ''} aria-label={mode === 'reopen' ? 'What is still wrong' : 'Comment text'} />
        <div class="rowf"><button type="button" class="ghost sm" onClick={() => { setMode('idle'); setText(''); }}>Cancel</button><button type="submit" class="primary sm">{mode === 'reopen' ? 'Send back' : 'Save'}</button></div>
      </form>}
      {c.replacement && <div class="swap"><del>{c.selectedText ?? c.anchor?.text}</del><ins>{c.replacement}</ins></div>}
      {(c.shots?.before || c.shots?.after) && <div class={'shots' + (c.shots.before && c.shots.after ? '' : ' one')}>
        {c.shots.before && <button onClick={() => zoom(c)} aria-label="Open the before picture"><img src={`${API}/shot/${c.id}/before?t=${c.shots.before}`} alt="" /><span>Before</span></button>}
        {c.shots.after && <button onClick={() => zoom(c)} aria-label="Open the after picture"><img src={`${API}/shot/${c.id}/after?t=${c.shots.after}`} alt="" /><span>After</span></button>}
      </div>}
      <div class="meta">{c.author}{c.anchor?.components?.[0] ? ` · ${c.anchor.components[0]}` : ''}{c.anchor?.viewport ? ` · ${c.anchor.viewport.w}px wide` : ''}{detached ? ' · element not on the page right now' : ''}</div>
      {c.replies.map((r) => <div class="reply"><b>{r.by === 'agent' ? 'Agent' : r.by}</b>{r.text}</div>)}
      {c.status === 'implemented' && task?.summary && <div class="reply"><b>{AGENT_LABEL[task.agent]}</b>{summaryFor(task.summary, c.id)}</div>}
      {mode === 'idle' && <div class="acts">
        {c.status === 'implemented' && <><button class="primary sm" onClick={() => status('verified')}><Icon name="check" size={14} />Looks right</button><button class="sm" onClick={() => setMode('reopen')}>Still wrong</button></>}
        {c.status === 'verified' && <button class="sm" onClick={() => setMode('reopen')}>Reopen</button>}
        {open && <><button class="ghost sm" onClick={() => status('deferred')}>Later</button><button class="ghost sm" onClick={() => status('rejected')}>Drop</button></>}
        {['deferred', 'rejected'].includes(c.status) && <button class="sm" onClick={() => status('open')}>Restore</button>}
        {children}
      </div>}
    </div>
  );
}

/** The part of an agent's summary that is about one comment, as plain text. Falls back to the start of the summary. */
function summaryFor(summary: string, id: string): string {
  const plain = (t: string) => t.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();
  const line = summary.split('\n').find((l) => l.includes(id));
  if (!line) return plain(summary).slice(0, 320);
  const text = plain(line.replace(id, '')).replace(/^[-•\d.\s[\]():—–-]+/, '').slice(0, 480);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const asText = (list: Comment[]) => list.map((c, i) => `${i + 1}. (${c.category}) ${c.text}\n   page: ${c.url}${c.anchor ? `\n   element: ${c.anchor.selector}${c.anchor.text ? `\n   text: "${c.anchor.text}"` : ''}${c.anchor.components?.length ? `\n   component: ${c.anchor.components.join(' < ')}` : ''}` : ''}${c.replacement ? `\n   replace "${c.selectedText ?? c.anchor?.text ?? ''}" with "${c.replacement}"` : ''}`).join('\n\n');

function Comments({ view, page, comments, act, say, flash, zoom, startComment }: { view: View; page: PageView | null; comments: Comment[]; act: Act; say: (m: string) => void; flash: string | null; zoom: (c: Comment) => void; startComment: () => void }) {
  const sendable = comments.filter((c) => ['open', 'reopened'].includes(c.status));
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const installed = (Object.keys(view.agents) as AgentName[]).filter((a) => view.agents[a]);
  const [agent, setAgent] = useState<AgentName>(installed[0] ?? 'claude');
  const chosen = sendable.filter((c) => !skip.has(c.id));
  const copy = () => navigator.clipboard.writeText(`Feedback on ${page?.route ?? location.pathname}${page?.file ? ` (${page.file})` : ''}:\n\n${asText(chosen)}`)
    .then(() => say('Copied. Paste it into any agent.'), () => say('Could not copy to the clipboard.'));
  const send = () => act(post('/task', { commentIds: chosen.map((c) => c.id), agent }).then((v) => { say(`Sent to ${AGENT_LABEL[agent]}. Keep reviewing, it shows up under Agents.`); return v; }));
  return (
    <>
      <div class="scroll">
        <States page={page} act={act} />
        {!comments.length && <div class="empty"><span class="badge"><Icon name="comment" size={18} /></span><b>No comments on this page</b>
          <span>Press <kbd>C</kbd>, then click anything on the page.</span><button class="sm" style="margin-top:4px" onClick={startComment}>Add a comment</button></div>}
        <div class="list">
          {comments.map((c, i) => <CommentCard key={c.id} c={c} n={i + 1} view={view} act={act} flash={flash === c.id} zoom={zoom}
            pick={sendable.includes(c) ? { on: !skip.has(c.id), toggle: () => setSkip((s) => { const n = new Set(s); if (!n.delete(c.id)) n.add(c.id); return n; }) } : undefined} />)}
        </div>
      </div>
      {sendable.length > 0 && <div class="foot">
        {installed.length > 0 ? <>
          <button class="primary" style="flex:1" disabled={!chosen.length} onClick={send}><Icon name="send" size={14} />Send {chosen.length} to</button>
          <select aria-label="Agent" value={agent} onChange={(e) => setAgent((e.target as HTMLSelectElement).value as AgentName)}>{installed.map((a) => <option value={a}>{AGENT_LABEL[a]}</option>)}</select>
        </> : <span class="meta" style="flex:1;margin:0">Neither claude nor codex is installed here. Copy the feedback instead.</span>}
        <button class="icon" disabled={!chosen.length} onClick={copy} aria-label="Copy as text" data-tip="Copy as text"><Icon name="copy" size={15} /></button>
      </div>}
    </>
  );
}

/** Named states of one page that a single look does not cover: an empty list, an error, another role. */
function States({ page, act }: { page: PageView | null; act: Act }) {
  const [name, setName] = useState('');
  const route = page?.route ?? location.pathname;
  const send = (n: string, done: boolean, removed = false) => act(post('/event', { type: 'page.check', route, name: n, done, removed }));
  const checks = page?.checks ?? [];
  return (
    <section class="states" aria-label="States of this page to check">
      <p class="label">States to check{checks.length ? ` · ${checks.filter((k) => k.done).length}/${checks.length}` : ''}</p>
      {checks.map((k) => <div class="state">
        <label class="check"><input type="checkbox" checked={k.done} onChange={() => send(k.name, !k.done)} /><span>{k.name}</span></label>
        <button class="ghost sm icon" aria-label={`Remove ${k.name}`} onClick={() => send(k.name, false, true)}><Icon name="x" size={13} /></button>
      </div>)}
      <form onSubmit={(e) => { e.preventDefault(); const n = name.trim().slice(0, 60); if (!n || !page) return; void send(n, false); setName(''); }}>
        <input type="text" value={name} disabled={!page} onInput={(e) => setName((e.target as HTMLInputElement).value)} placeholder="Add one: empty list, error, signed in as applicant" aria-label="Add a state to check" />
        <button class="sm" type="submit" disabled={!name.trim() || !page}>Add</button>
      </form>
    </section>
  );
}

function AllOpen({ view, comments, route, go, act, say, zoom }: { view: View; comments: Comment[]; route: string | null; go: (p: PageView) => void; act: Act; say: (m: string) => void; zoom: (c: Comment) => void }) {
  const routes = [...new Set(comments.map((c) => c.route))];
  if (!comments.length) return <div class="empty"><span class="badge"><Icon name="check" size={18} /></span><b>Nothing waiting</b><span>Every comment is verified, dropped or set aside for later.</span></div>;
  return (
    <>
      <div class="scroll">
        {routes.map((r) => {
          const list = comments.filter((c) => c.route === r), p = view.pages.find((x) => x.route === r);
          return <section>
            <div class="pagehead"><span class={'dot ' + dotOf(p ?? null)} /><span class="mono" style="flex:1;color:var(--ink);overflow:hidden;text-overflow:ellipsis">{r}</span>
              {r !== route && <button class="link" onClick={() => (p ? go(p) : location.assign(list[0].url))}>Open</button>}</div>
            <div class="list" style="padding-top:6px">{list.map((c) => <CommentCard key={c.id} c={c} view={view} act={act} zoom={zoom} />)}</div>
          </section>;
        })}
      </div>
      <div class="foot"><span class="meta" style="flex:1;margin:0">{comments.length} waiting on {routes.length} page{routes.length === 1 ? '' : 's'}</span>
        <button class="sm" onClick={() => navigator.clipboard.writeText(asText(comments)).then(() => say('Copied every open comment.'), () => say('Could not copy to the clipboard.'))}><Icon name="copy" size={14} />Copy all</button></div>
    </>
  );
}

function Agents({ view, logs, setLogs, act }: { view: View; logs: Record<string, LogEntry[]>; setLogs: (f: (l: Record<string, LogEntry[]>) => Record<string, LogEntry[]>) => void; act: Act }) {
  const [open, setOpen] = useState<string | null>(view.tasks.find((t) => ['running', 'needs_reply', 'ready'].includes(t.status))?.id ?? view.tasks[0]?.id ?? null);
  const [reply, setReply] = useState('');
  const feed = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    fetch(`${API}/task/${open}/log`).then((r) => r.json()).then((entries) => setLogs((l) => ({ ...l, [open]: entries }))).catch(() => {});
  }, [open]);
  useEffect(() => { if (feed.current) feed.current.scrollTop = feed.current.scrollHeight; }, [logs, open]);
  const [patch, setPatch] = useState('');
  const openTask = view.tasks.find((t) => t.id === open);
  useEffect(() => {
    setPatch('');
    if (openTask?.status === 'ready') fetch(`${API}/task/${openTask.id}/patch`).then((r) => r.text()).then(setPatch).catch(() => {});
  }, [open, openTask?.status]);
  if (!view.tasks.length) return <div class="empty"><span class="badge"><Icon name="spark" size={18} /></span><b>No agent runs yet</b><span>Send a page's comments to an agent. It works in this repository, one task at a time, while you keep reviewing.</span></div>;
  return (
    <div class="scroll">
      <div class="note plain"><Icon name="alert" size={15} /><span>{view.project.isolate
        ? 'Agents work in a separate copy of the repository. Your files change only when you apply their changes.'
        : 'Agents edit the files your dev server is showing, so a page can reload while you look at it.'}</span></div>
      <div class="list">
        {view.tasks.map((t) => {
          const isOpen = open === t.id;
          return <div class="card">
            <button class="ghost" style="width:100%;height:auto;padding:0;gap:8px;justify-content:flex-start;border-radius:8px;background:none" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : t.id)}>
              <span class={'chip ' + t.status}>{TASK_LABEL[t.status]}</span>
              <span class="mono" style="flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis;color:var(--ink)">{t.route}</span>
              <span class="meta" style="margin:0">{AGENT_LABEL[t.agent]} · {t.commentIds.length}</span>
            </button>
            {isOpen && <>
              {t.question && t.status === 'needs_reply' && <div class="note"><Icon name="alert" size={15} /><span>{t.question}</span></div>}
              {t.summary && t.status !== 'needs_reply' && <p style="margin-top:8px">{t.summary.replace(/[*`]/g, '')}</p>}
              {!!t.files?.length && <div class="meta">Changed: {t.files.join(', ')}</div>}
              {t.status === 'ready' && <pre class="diff" aria-label="Proposed changes">{patch.split('\n').filter((l) => !/^(index |diff --git|new file|deleted file|similarity|rename)/.test(l)).map((l) =>
                <span class={l.startsWith('+') && !l.startsWith('+++') ? 'add' : l.startsWith('-') && !l.startsWith('---') ? 'del' : l.startsWith('@@') || l.startsWith('+++') || l.startsWith('---') ? 'hunk' : ''}>{l + '\n'}</span>)}</pre>}
              {t.status === 'ready' && <div class="acts"><button class="primary sm" onClick={() => act(post('/task/apply', { taskId: t.id }))}><Icon name="check" size={14} />Apply to my files</button>
                <button class="sm" onClick={() => act(post('/task/discard', { taskId: t.id }))}>Discard</button></div>}
              <div class="feed" ref={feed}>{(logs[t.id] ?? []).map((e) => <div class={e.kind}>{e.kind === 'tool' ? '› ' : e.kind === 'you' ? 'you: ' : ''}{e.text}</div>)}{!(logs[t.id] ?? []).length && <div class="tool">No output yet.</div>}</div>
              {['needs_reply', 'ready', 'done', 'failed', 'cancelled'].includes(t.status) && <form style="display:flex;gap:6px;margin-top:10px" onSubmit={(e) => { e.preventDefault(); if (!reply.trim()) return; void act(post('/task/reply', { taskId: t.id, text: reply.trim() })); setReply(''); }}>
                <input type="text" style="border-radius:999px;height:32px" value={reply} onInput={(e) => setReply((e.target as HTMLInputElement).value)} placeholder={t.status === 'needs_reply' ? 'Answer the question' : 'Follow up with this agent'} aria-label="Message to the agent" />
                <button class="primary icon" type="submit" aria-label="Send" disabled={!reply.trim()}><Icon name="send" size={14} /></button>
              </form>}
              <div class="acts">
                {['queued', 'running'].includes(t.status) && <button class="sm" onClick={() => act(post('/task/cancel', { taskId: t.id }))}>Cancel</button>}
                {['failed', 'cancelled'].includes(t.status) && <button class="sm" onClick={() => act(post('/task/retry', { taskId: t.id }))}>Run again</button>}
                {t.status === 'done' && <button class="sm" onClick={() => location.assign(view.pages.find((p) => p.route === t.route)?.example ?? t.route)}>Open the page to check<Icon name="arrow" size={14} /></button>}
              </div>
            </>}
          </div>;
        })}
      </div>
    </div>
  );
}

if (window.top === window && !document.querySelector('pagepass-root')) {
  const host = document.createElement('pagepass-root');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = CSS_TEXT;
  const fonts = document.createElement('style');
  fonts.textContent = FONT_FACES;
  const mount = document.createElement('div');
  shadow.append(style, mount);
  // The font rules sit beside the shadow root, as a child of our own element, so the app's <head> is left alone.
  host.appendChild(fonts);
  const attach = () => { document.documentElement.appendChild(host); render(<App host={host} mount={mount} />, mount); };
  if (document.body) attach(); else addEventListener('DOMContentLoaded', attach);
  // Frameworks that replace <body> on navigation can drop the host; put it back.
  setInterval(() => { if (!host.isConnected) document.documentElement.appendChild(host); }, 1000);
}
