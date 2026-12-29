import { render, type ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CATEGORIES, matchRoute, sizeOf, type AgentName, type Anchor, type Category, type Comment, type Coverage, type PageStatus, type PageView, type Session, type Size, type Task } from '../shared';
import { describe, describeArea, describePoint, locate, place, type Box } from './anchor';
import { Icon, Ring } from './icons';
import { capture } from './shots';
import { CSS_TEXT, FONT_FACES } from './styles';

interface View {
  project: { name?: string; root: string; target: string; branch: string | null; scanError?: string; shots: boolean; isolate: boolean };
  me: string; agents: Record<AgentName, boolean>; session: Session | null;
  pages: PageView[]; coverage: Coverage; comments: Comment[]; tasks: Task[];
}
interface LogEntry { kind: string; text: string }
type Kind = 'element' | 'point' | 'area' | 'page';
interface Draft { kind: Kind; anchor: Anchor | null; x: number; y: number; selectedText?: string; shot: Promise<string | null> | null }
const KIND_LABEL: Record<Kind, string> = { element: 'element', point: 'spot', area: 'area', page: 'whole page' };
const kindOf = (a: Anchor | null): Kind => (!a ? 'page' : a.kind ?? 'element');
// A click on the page background or a large container means a spot, not that whole container.
const roomy = (el: Element) => { const r = el.getBoundingClientRect(); return el === document.body || el === document.documentElement || (el.childElementCount > 0 && r.width * Math.min(r.height, innerHeight) > innerWidth * innerHeight * 0.45); };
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
  const [band, setBand] = useState<Box | null>(null);
  const [added, setAdded] = useState(0);
  const flush = useRef<(() => void) | null>(null); // saves or drops the comment being written
  const shotsOn = useRef(false);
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
        const s = place(c.anchor!, true);
        const data = s && await capture(s.el, c.anchor!.kind === 'area' ? s.rect : undefined);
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
  const leave = () => { setCommenting(false); setDraft(null); if (added) { setRight(true); setTab('page'); } setAdded(0); };
  const showComment = (id: string) => { setRight(true); setTab('page'); setFlash(id); setTimeout(() => setFlash((f) => (f === id ? null : f)), 1400); };

  // Comment mode stays on until Esc. A click picks an element (or a spot on open ground), a drag marks an area.
  // The page must not react to any of it.
  useEffect(() => {
    if (!commenting) { setHover(null); setBand(null); return; }
    const ours = (e: Event) => e.composedPath().includes(host);
    const stop = (e: Event) => { if (!ours(e)) { e.preventDefault(); e.stopImmediatePropagation(); } };
    const near = (x: number, y: number) => ({ x: Math.max(8, Math.min(x, innerWidth - 356)), y: Math.max(8, Math.min(y + 14, innerHeight - 330)) });
    let from: { x: number; y: number; el: Element } | null = null, dragged: Box | null = null;
    const down = (e: PointerEvent) => {
      if (ours(e)) return;
      stop(e);
      if (e.button !== 0) return;
      flush.current?.(); // a half-written comment is saved before the next one starts
      from = { x: e.clientX, y: e.clientY, el: e.target as Element }; dragged = null;
    };
    const move = (e: MouseEvent) => {
      if (from && (Math.abs(e.clientX - from.x) > 6 || Math.abs(e.clientY - from.y) > 6)) {
        dragged = { x: Math.min(from.x, e.clientX), y: Math.min(from.y, e.clientY), w: Math.abs(e.clientX - from.x), h: Math.abs(e.clientY - from.y) };
        setBand(dragged); setHover(null);
      } else if (!from) setHover(ours(e) ? null : (e.target as Element));
    };
    const up = (e: MouseEvent) => {
      if (!from) return;
      stop(e);
      const f = from, box = dragged;
      from = null; dragged = null; setBand(null); setHover(null);
      const shots = shotsOn.current;
      if (box && box.w > 10 && box.h > 10) {
        const { el, anchor } = describeArea(box);
        setDraft({ kind: 'area', anchor, ...near(box.x + box.w - 340, box.y + box.h), shot: shots ? capture(el, box) : null });
      } else if (e.altKey || roomy(f.el)) {
        setDraft({ kind: 'point', anchor: describePoint(f.el, f.x, f.y), ...near(f.x, f.y), shot: shots && !roomy(f.el) ? capture(f.el) : null });
      } else {
        const sel = String(getSelection() ?? '').trim();
        setDraft({ kind: 'element', anchor: describe(f.el), ...near(f.x, f.y), selectedText: sel ? sel.slice(0, 400) : undefined, shot: shots ? capture(f.el) : null });
      }
    };
    // Some designs put text under a click-through layer; while picking, every element must be hittable.
    const hit = document.createElement('style');
    hit.textContent = '*:not(pagepass-root){pointer-events:auto!important;cursor:crosshair!important;user-select:none!important}';
    document.head.appendChild(hit);
    // Pointer events drive it: cancelling pointerdown also stops the browser sending the page its mouse events.
    const swallow = ['click', 'mousedown', 'mouseup', 'submit', 'dblclick', 'contextmenu'];
    addEventListener('pointermove', move, true); addEventListener('pointerdown', down, true); addEventListener('pointerup', up, true);
    swallow.forEach((n) => addEventListener(n, stop, true));
    return () => { hit.remove(); removeEventListener('pointermove', move, true); removeEventListener('pointerdown', down, true); removeEventListener('pointerup', up, true); swallow.forEach((n) => removeEventListener(n, stop, true)); };
  }, [commenting]);

  // Shortcuts are single keys, so they are ignored while typing or when a modifier is held.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (zoom) setZoom(null); else if (draft) setDraft(null); else if (commenting) leave(); else return; e.stopPropagation(); return; }
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const run = (f: () => void) => { e.preventDefault(); e.stopImmediatePropagation(); f(); };
      if (k === 'c') run(() => (commenting ? leave() : setCommenting(true)));
      else if (k === 'n') run(next);
      else if (k === 'a') run(approve);
      else if (k === '[') run(() => setLeft((v) => !v));
      else if (k === ']') run(() => setRight((v) => !v));
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  });

  if (!view) return null;
  shotsOn.current = view.project.shots;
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
          {tab === 'page' && <Comments view={view} page={page} comments={here} act={act} say={say} flash={flash} zoom={setZoom} startComment={() => setCommenting(true)} />}
          {tab === 'all' && <AllOpen view={view} comments={waitingAll} route={route} go={go} act={act} say={say} zoom={setZoom} done={() => setTab('agents')} />}
          {tab === 'agents' && <Agents view={view} logs={logs} setLogs={setLogs} act={act} />}
        </aside>
      )}

      {commenting && <div class="hint" role="status">
        <span>{draft ? 'Enter saves. Click the next thing to keep going.' : 'Click an element, or drag to mark an area'}</span>
        {!draft && <button class="sm" onClick={() => setDraft({ kind: 'page', anchor: null, x: Math.max(8, innerWidth / 2 - 170), y: 64, shot: null })}>Whole page</button>}
        {added > 0 && <span class="ct">{added} added</span>}
        <button class="sm done" onClick={leave}>Done<kbd>Esc</kbd></button>
      </div>}
      {commenting && hr && !roomy(hover!) && <><div class="hl" style={{ left: hr.left + 'px', top: hr.top + 'px', width: hr.width + 'px', height: hr.height + 'px' }} />
        <div class="hltag" style={{ left: hr.left + 'px', top: Math.max(2, hr.top - 24) + 'px' }}>{hover!.tagName.toLowerCase()}</div></>}
      {band && <div class="hl area" style={{ left: band.x + 'px', top: band.y + 'px', width: band.w + 'px', height: band.h + 'px' }} />}
      {draft?.anchor && (() => { const s = place(draft.anchor); return s && (s.point
        ? <div class="spot" style={{ left: s.point.x + 'px', top: s.point.y + 'px' }} />
        : <div class={'hl held' + (draft.kind === 'area' ? ' area' : '')} style={{ left: s.rect.x + 'px', top: s.rect.y + 'px', width: s.rect.w + 'px', height: s.rect.h + 'px' }} />); })()}

      {here.map((cm, i) => {
        if (!cm.anchor || ['verified', 'rejected', 'deferred'].includes(cm.status)) return null;
        const s = place(cm.anchor, cm.status === 'implemented');
        if (!s) return null;
        const r = s.rect;
        if (!s.point && (r.y + r.h < 0 || r.y > innerHeight || !r.w)) return null;
        const at = s.point ? { left: s.point.x, top: s.point.y - 24 } : { left: Math.min(innerWidth - 28, r.x + r.w - 12), top: Math.max(2, r.y - 12) };
        return <>
          {cm.anchor.kind === 'area' && <div class={'areabox ' + cm.status + (flash === cm.id ? ' lit' : '')} style={{ left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }} />}
          <button class={'pin ' + cm.status} aria-label={`Comment ${i + 1}: ${cm.text}`} style={{ left: at.left + 'px', top: at.top + 'px' }} onClick={() => showComment(cm.id)}>{i + 1}</button>
        </>;
      })}

      {draft && <Composer key={(draft.anchor?.selector ?? 'page') + draft.x + ':' + draft.y} draft={draft} cancel={() => setDraft(null)} flush={flush}
        existing={draft.kind === 'element' ? here.filter((x) => !x.anchor?.kind && x.anchor?.selector === draft.anchor!.selector && WAITING.includes(x.status)) : []}
        submit={(d) => {
          const commentId = 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          const shot = draft.shot;
          void act(ensurePage().then(() => post('/event', { type: 'comment.add', commentId, route: route ?? path, url: path, anchor: draft.anchor, selectedText: draft.selectedText, ...d })))
            .then(() => shot).then((data) => { if (data) void post('/shot', { commentId, kind: 'before', data }).then(setView).catch(() => {}); });
          setDraft(null);
          if (commenting) setAdded((n) => n + 1); else showComment(commentId);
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
        <button class={'b' + (commenting ? ' picking' : '')} aria-pressed={commenting} onClick={() => (commenting ? leave() : setCommenting(true))}><Icon name="comment" /><span class="lbl">Comment</span><kbd>C</kbd></button>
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
  const [editing, setEditing] = useState(false);
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const here = view.pages.find((p) => p.route === route)?.group;
  const listEl = useRef<HTMLDivElement>(null);
  // Keep the page you are on in the middle of the list, so the pages around it are in view. Only the list scrolls.
  useEffect(() => {
    const box = listEl.current, row = box?.querySelector<HTMLElement>('.row.cur');
    if (box && row) box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2 + row.offsetHeight / 2;
  }, [route, here]);
  const [goal, setGoal] = useState(view.session?.goal ?? '');
  const [scope, setScope] = useState(view.session?.scope ?? '');
  const [phone, setPhone] = useState(view.session?.sizes.includes('phone') ?? false);
  const c = view.coverage;
  const sized = !!view.session?.sizes.length;
  const groups = [...new Set(view.pages.map((p) => p.group))];
  const inScope = view.pages.filter((p) => p.inScope);
  const tests: Record<Filter, (p: PageView) => boolean> = { all: () => true, todo: needs, stale: (p) => !!p.stale, feedback: (p) => p.openComments + p.toVerify > 0 };
  const list = inScope.filter(tests[filter]).filter((p) => !q.trim() || p.route.toLowerCase().includes(q.trim().toLowerCase()));
  // Sections with one page are listed plainly; only real sections become folders.
  const count = (g: string) => inScope.filter((p) => p.group === g).length;
  const folders = groups.filter((g) => count(g) > 1);
  const lone = list.filter((p) => count(p.group) <= 1);
  const narrowed = filter !== 'all' || !!q.trim();
  const row = (p: PageView, label: string, inner = false) => <button class={'row' + (inner ? ' in' : '') + (p.route === route ? ' cur' : '')} aria-current={p.route === route ? 'page' : undefined} onClick={() => go(p)} title={`${p.route}\n${stateOf(p)}${p.file ? '\n' + p.file : ''}`}>
    <span class={'dot ' + dotOf(p)} />
    <span class="r">{label}</span>
    {p.toVerify ? <span class="n hot">{p.toVerify} to check</span> : open(p).length ? <span class="n">{open(p).length} state{open(p).length === 1 ? '' : 's'}</span> : p.openComments ? <span class="n">{p.openComments} open</span> : p.dynamic && !p.example ? <span class="n">no example</span> : null}
    {sized && <span class="sz" aria-label={`Checked at: ${p.sizes.join(', ') || 'no width yet'}`}>
      <span class={p.sizes.includes('desktop') ? 'got' : ''}><Icon name="desktop" size={13} /></span><span class={p.sizes.includes('phone') ? 'got' : ''}><Icon name="phone" size={13} /></span>
    </span>}
  </button>;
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
            <textarea ref={focusOnce} value={goal} onInput={(e) => setGoal((e.target as HTMLTextAreaElement).value)} placeholder="For example: tidy the layout and wording on every applicant page before the pilot" aria-label="Review goal" />
            <label class="check"><input type="checkbox" checked={phone} onChange={(e) => setPhone((e.target as HTMLInputElement).checked)} />Check every page at phone width too</label>
            <div class="rowf">
              <select aria-label="Which pages" value={scope} onChange={(e) => setScope((e.target as HTMLSelectElement).value)}>
                <option value="">All {view.pages.length} pages</option>
                {groups.map((g) => <option value={g}>{g} only ({view.pages.filter((p) => p.group === g).length})</option>)}
              </select>
              <button type="button" class="ghost" onClick={() => setEditing(false)}>Cancel</button>
              <button class="primary" type="submit" disabled={!goal.trim()}>Start</button>
            </div>
          </form>
        ) : (
          <>
            <div class="sum">
              <div class="big"><b>{c.reviewed}</b><span>of {c.required} pages reviewed</span></div>
              <button class="ghost sm icon" aria-label="Export the review as Markdown" data-tip="Export" onClick={() => window.open(API + '/export', '_blank', 'noopener')}><Icon name="download" size={15} /></button>
            </div>
            <div class="meter" role="img" aria-label={`${c.reviewed} of ${c.required} reviewed, ${c.approved} approved`}>
              <i style={{ width: pct(c.approved), background: 'var(--ok)' }} /><i style={{ width: pct(c.reviewed - c.approved), background: '#7d838c' }} />
              <i style={{ width: pct(c.stale + c.partial), background: '#f08c00' }} /><i style={{ width: pct(c.blocked), background: 'var(--bad)' }} />
            </div>
            <div class="nums">
              {c.approved > 0 && <span><i style="background:var(--ok)" /><b>{c.approved}</b> approved</span>}
              {c.reviewed - c.approved > 0 && <span><i style="background:#7d838c" /><b>{c.reviewed - c.approved}</b> reviewed only</span>}
              {c.stale > 0 && <span><i style="background:#f08c00" /><b>{c.stale}</b> changed since</span>}
              {c.partial > 0 && <span><i style="background:#f08c00" /><b>{c.partial}</b> part checked</span>}
              {c.blocked > 0 && <span><i style="background:var(--bad)" /><b>{c.blocked}</b> blocked</span>}
              {c.excluded > 0 && <span><i style="border:1px dashed var(--faint)" /><b>{c.excluded}</b> out of scope</span>}
            </div>
            <button class="goalline" onClick={() => setEditing(true)} data-tip={view.session ? 'Change the goal' : undefined}>
              <Icon name="target" size={14} />
              {view.session ? <span><b>{view.session.goal}</b>{view.session.scope ? ` · ${view.session.scope} only` : ''}{sized ? ' · desktop and phone' : ''}</span> : <span>Set a goal or narrow to one section</span>}
            </button>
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
      <div class="scroll" ref={listEl}>
        {lone.length > 0 && <section>{lone.map((p) => row(p, p.route))}</section>}
        {folders.map((g) => {
          const rows = list.filter((p) => p.group === g);
          if (!rows.length) return null;
          const isOpen = narrowed || (folds[g] ?? saved('fold:' + g, view.pages.length <= 20 || here === g));
          const done = rows.filter((p) => !needs(p) && p.status !== 'blocked').length;
          const notes = rows.reduce((n, p) => n + p.openComments + p.toVerify, 0);
          return <section class="folder">
            <button class={'fold' + (here === g ? ' here' : '')} aria-expanded={isOpen} onClick={() => { save('fold:' + g, !isOpen); setFolds((f) => ({ ...f, [g]: !isOpen })); }}>
              <span class={'tw' + (isOpen ? ' open' : '')}><Icon name="chevron" size={14} /></span>
              <span class="name">{g}</span>
              {!isOpen && notes > 0 && <span class="n">{notes} comment{notes === 1 ? '' : 's'}</span>}
              <span class={'prog' + (done === rows.length ? ' all' : '')}>{done}/{rows.length}</span>
            </button>
            {isOpen && rows.map((p) => row(p, p.route.startsWith('/' + g + '/') ? p.route.slice(g.length + 1) : p.route, true))}
          </section>;
        })}
        {!list.length && <div class="empty"><span class="badge"><Icon name="search" size={18} /></span><b>No pages here</b><span>Nothing matches this filter{q ? ' and search' : ''}.</span></div>}
      </div>
    </aside>
  );
}

function Composer({ draft, existing, submit, cancel, flush }: { draft: Draft; existing: Comment[]; submit: (d: { text: string; category: Category; replacement?: string }) => void; cancel: () => void; flush: { current: (() => void) | null } }) {
  const [text, setText] = useState('');
  const [category, setCategory] = useState<Category>(draft.selectedText ? 'content' : draft.kind === 'area' ? 'layout' : 'visual');
  const [replacement, setReplacement] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const ok = text.trim() || replacement.trim();
  const send = () => { if (!ok) return; submit({ text: text.trim() || `Replace the text with: ${replacement.trim()}`, category, replacement: replacement.trim() || undefined }); };
  // Clicking the next thing on the page saves what is written here, or drops it if nothing is.
  flush.current = () => (ok ? send() : cancel());
  useEffect(() => () => { flush.current = null; }, []);
  const a = draft.anchor;
  const original = draft.kind === 'element' ? draft.selectedText ?? a?.text : undefined;
  const about = draft.kind === 'page' ? 'A note about this page as a whole' : original ?? a?.near;
  return (
    <form class="composer" style={{ left: draft.x + 'px', top: draft.y + 'px' }} onSubmit={(e) => { e.preventDefault(); send(); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); send(); } }}>
      <div class="on-el"><span class="chip mono">{draft.kind === 'element' ? a?.components?.[0] ?? a?.tag : KIND_LABEL[draft.kind]}</span><span>{about ? (draft.kind === 'page' ? about : `“${about.slice(0, 60)}”`) : a ? `in <${a.tag}>` : ''}</span></div>
      {existing.length > 0 && <div class="note" style="margin:0"><Icon name="alert" size={15} /><span>Already {existing.length === 1 ? 'a comment' : `${existing.length} comments`} on this element: “{existing[0].text.slice(0, 80)}”</span></div>}
      <textarea ref={ref} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} placeholder={draft.kind === 'page' ? 'What should change on this page?' : 'What should change here?'} aria-label="Comment" />
      <div class="cats" role="group" aria-label="Kind of feedback">
        {CATEGORIES.map((k) => <button type="button" class={category === k ? 'on' : ''} aria-pressed={category === k} onClick={() => setCategory(k)}>{k}</button>)}
      </div>
      {category === 'content' && original && <input type="text" value={replacement} onInput={(e) => setReplacement((e.target as HTMLInputElement).value)} placeholder="New wording (optional)" aria-label="New wording" />}
      <div class="rowf">
        <span class="meta" style="margin:0">Shift+Enter for a new line</span><span class="sp" />
        <button type="button" class="ghost sm" onClick={cancel}>Cancel</button>
        <button type="submit" class="primary sm" disabled={!ok}>Save<kbd>↵</kbd></button>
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
        <span class="chip">{c.category}</span>{kindOf(c.anchor) !== 'element' && <span class="chip">{KIND_LABEL[kindOf(c.anchor)]}</span>}<span class={'chip ' + c.status}>{COMMENT_LABEL[c.status]}</span>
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

const asText = (list: Comment[]) => list.map((c, i) => `${i + 1}. (${c.category}) ${c.text}\n   page: ${c.url}${!c.anchor ? '\n   about: the whole page' : ''}${c.anchor?.near ? `\n   text there: "${c.anchor.near}"` : ''}${c.anchor ? `\n   ${c.anchor.kind === 'point' ? 'spot in' : c.anchor.kind === 'area' ? 'area in' : 'element:'} ${c.anchor.selector}${c.anchor.text ? `\n   text: "${c.anchor.text}"` : ''}${c.anchor.components?.length ? `\n   component: ${c.anchor.components.join(' < ')}` : ''}` : ''}${c.replacement ? `\n   replace "${c.selectedText ?? c.anchor?.text ?? ''}" with "${c.replacement}"` : ''}`).join('\n\n');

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
          <span>Press <kbd>C</kbd>, then click an element, drag an area, or pick Whole page.</span><button class="sm" style="margin-top:4px" onClick={startComment}>Add a comment</button></div>}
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

/** Everything still waiting, across pages. Tick comments from any number of pages and send them as one task. */
function AllOpen({ view, comments, route, go, act, say, zoom, done }: { view: View; comments: Comment[]; route: string | null; go: (p: PageView) => void; act: Act; say: (m: string) => void; zoom: (c: Comment) => void; done: () => void }) {
  const routes = [...new Set(comments.map((c) => c.route))];
  const sendable = comments.filter((c) => ['open', 'reopened'].includes(c.status));
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const installed = (Object.keys(view.agents) as AgentName[]).filter((a) => view.agents[a]);
  const [agent, setAgent] = useState<AgentName>(installed[0] ?? 'claude');
  const chosen = sendable.filter((c) => !skip.has(c.id));
  const chosenPages = new Set(chosen.map((c) => c.route)).size;
  const set = (ids: string[], on: boolean) => setSkip((s) => { const n = new Set(s); for (const id of ids) if (on) n.delete(id); else n.add(id); return n; });
  if (!comments.length) return <div class="empty"><span class="badge"><Icon name="check" size={18} /></span><b>Nothing waiting</b><span>Every comment is verified, dropped or set aside for later.</span></div>;
  const send = () => act(post('/task', { commentIds: chosen.map((c) => c.id), agent }).then((v) => { say(`Sent ${chosen.length} from ${chosenPages} page${chosenPages === 1 ? '' : 's'} to ${AGENT_LABEL[agent]}.`); done(); return v; }));
  const text = chosen.length ? chosen : comments;
  return (
    <>
      <div class="scroll">
        {routes.map((r) => {
          const list = comments.filter((c) => c.route === r), p = view.pages.find((x) => x.route === r);
          const mine = list.filter((c) => sendable.includes(c)), on = mine.filter((c) => !skip.has(c.id)).length;
          return <section>
            <div class="pagehead">
              {mine.length > 0 && <input type="checkbox" aria-label={`Include all of ${r}`} checked={on === mine.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < mine.length; }} onChange={() => set(mine.map((c) => c.id), on !== mine.length)} />}
              <span class={'dot ' + dotOf(p ?? null)} /><span class="mono" style="flex:1;color:var(--ink);overflow:hidden;text-overflow:ellipsis">{r}</span>
              <span class="meta" style="margin:0">{list.length}</span>
              {r !== route && <button class="link" onClick={() => (p ? go(p) : location.assign(list[0].url))}>Open</button>}</div>
            <div class="list" style="padding-top:6px">{list.map((c) => <CommentCard key={c.id} c={c} view={view} act={act} zoom={zoom}
              pick={sendable.includes(c) ? { on: !skip.has(c.id), toggle: () => set([c.id], skip.has(c.id)) } : undefined} />)}</div>
          </section>;
        })}
      </div>
      <div class="foot">
        {sendable.length > 0 && installed.length > 0 ? <>
          <button class="primary" style="flex:1" disabled={!chosen.length} onClick={send}><Icon name="send" size={14} />Send {chosen.length} from {chosenPages} page{chosenPages === 1 ? '' : 's'} to</button>
          <select aria-label="Agent" value={agent} onChange={(e) => setAgent((e.target as HTMLSelectElement).value as AgentName)}>{installed.map((a) => <option value={a}>{AGENT_LABEL[a]}</option>)}</select>
        </> : <span class="meta" style="flex:1;margin:0">{comments.length} waiting on {routes.length} page{routes.length === 1 ? '' : 's'}</span>}
        <button class="icon" onClick={() => navigator.clipboard.writeText(asText(text)).then(() => say(`Copied ${text.length} comment${text.length === 1 ? '' : 's'}.`), () => say('Could not copy to the clipboard.'))} aria-label="Copy as text" data-tip="Copy as text"><Icon name="copy" size={15} /></button>
      </div>
    </>
  );
}

const pagesOf = (view: View, t: Task) => new Set(t.commentIds.map((id) => view.comments.find((c) => c.id === id)?.route ?? t.route)).size;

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
              <span class="mono" style="flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis;color:var(--ink)">{t.route}{pagesOf(view, t) > 1 ? ` + ${pagesOf(view, t) - 1} more` : ''}</span>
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
