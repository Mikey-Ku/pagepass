import type { Anchor } from '../shared';

const generated = (id: string) => /^(:|radix-|headlessui-|react-aria)|\d{4,}|^_r_/.test(id);
const esc = (s: string) => CSS.escape(s);
const clip = (s: string | null | undefined, n = 90) => { const t = (s ?? '').replace(/\s+/g, ' ').trim(); return t ? t.slice(0, n) : undefined; };

/** A short CSS path. Stable hooks (test ids, hand-written ids) are preferred over position. */
export function selectorFor(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  for (let depth = 0; cur && cur !== document.documentElement && depth < 6; depth++) {
    const tid = cur.getAttribute('data-testid');
    if (tid) { parts.unshift(`[data-testid="${tid}"]`); break; }
    if (cur.id && !generated(cur.id)) { parts.unshift('#' + esc(cur.id)); break; }
    const tag = cur.tagName.toLowerCase();
    const parent: Element | null = cur.parentElement;
    const same = parent ? [...parent.children].filter((c) => c.tagName === cur!.tagName) : [];
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(cur) + 1})` : tag);
    cur = parent;
  }
  return parts.join(' > ') || 'body';
}

// React and Next.js wrappers that sit around every page; naming them would not help find the code.
const FRAMEWORK = /^(Fragment|Suspense|Root|ServerRoot|Head|HotReload|AppRouter|SegmentViewNode|RenderFromTemplateContext|Client(Page|Segment)Root|.*(Provider|Boundary|Router|Handler|Context|Announcer|Overlay|Indicator))$/;

/** Names of the React components that rendered this element, innermost first. Development builds only. */
function reactComponents(el: Element): string[] {
  const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
  const out: string[] = [];
  let f: any = key ? (el as any)[key] : null;
  for (let i = 0; f && i < 60 && out.length < 4; i++, f = f.return) {
    const t = f.type;
    const name = typeof t === 'function' ? t.displayName || t.name : t?.displayName || t?.render?.name;
    if (name && /^[A-Z]/.test(name) && !FRAMEWORK.test(name) && out[out.length - 1] !== name) out.push(name);
  }
  return out;
}

export interface Box { x: number; y: number; w: number; h: number }
const frac = (n: number) => Math.round(n * 10000) / 10000;

/** The deepest element that holds the whole box. */
export function holderOf(b: Box): Element {
  let el: Element | null = document.elementFromPoint(b.x + b.w / 2, b.y + b.h / 2);
  for (; el && el !== document.body; el = el.parentElement) {
    const r = el.getBoundingClientRect();
    if (r.left <= b.x + 1 && r.top <= b.y + 1 && r.right >= b.x + b.w - 1 && r.bottom >= b.y + b.h - 1) return el;
  }
  return document.body;
}

/** Visible text inside a box, in reading order. */
function textIn(root: Element, b: Box): string | undefined {
  const out: string[] = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n && out.join(' ').length < 200; n = w.nextNode()) {
    const t = (n.textContent ?? '').trim(), p = n.parentElement;
    if (!t || !p || p.closest('pagepass-root,script,style')) continue;
    const r = p.getBoundingClientRect();
    if (r.width && r.right > b.x && r.left < b.x + b.w && r.bottom > b.y && r.top < b.y + b.h) out.push(t);
  }
  return clip(out.join(' '), 200);
}

/** A spot inside an element: where the reviewer clicked, in viewport coordinates. */
export function describePoint(target: Element, x: number, y: number): Anchor {
  const el = target === document.documentElement ? document.body : target;
  const r = el.getBoundingClientRect(), a = describe(el);
  // On a large container the text that matters is what sits right around the spot.
  return { ...a, text: undefined, near: el.childElementCount ? textIn(el, { x: x - 140, y: y - 50, w: 280, h: 100 }) : a.text, kind: 'point', at: { x: frac((x - r.left) / (r.width || 1)), y: frac((y - r.top) / (r.height || 1)) } };
}

/** An area the reviewer dragged, stored against the deepest element that holds all of it. */
export function describeArea(b: Box): { el: Element; anchor: Anchor } {
  const el = holderOf(b), r = el.getBoundingClientRect(), a = describe(el);
  return { el, anchor: { ...a, text: undefined, near: textIn(el, b), kind: 'area',
    box: { x: frac((b.x - r.left) / (r.width || 1)), y: frac((b.y - r.top) / (r.height || 1)), w: frac(b.w / (r.width || 1)), h: frac(b.h / (r.height || 1)) } } };
}

/** Where a comment sits right now, in viewport coordinates: the element, or the spot or area inside it. */
export function place(a: Anchor, changed = false): { el: Element; rect: Box; point?: { x: number; y: number } } | null {
  const el = locate(a, changed);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (a.kind === 'point' && a.at) return { el, rect: { x: r.left, y: r.top, w: r.width, h: r.height }, point: { x: r.left + a.at.x * r.width, y: r.top + a.at.y * r.height } };
  if (a.kind === 'area' && a.box) return { el, rect: { x: r.left + a.box.x * r.width, y: r.top + a.box.y * r.height, w: a.box.w * r.width, h: a.box.h * r.height } };
  return { el, rect: { x: r.left, y: r.top, w: r.width, h: r.height } };
}

export function describe(el: Element): Anchor {
  const r = el.getBoundingClientRect();
  return {
    selector: selectorFor(el),
    tag: el.tagName.toLowerCase(),
    role: el.getAttribute('role') ?? undefined,
    name: clip(el.getAttribute('aria-label') ?? el.getAttribute('alt') ?? el.getAttribute('placeholder') ?? el.getAttribute('title'), 60),
    // Form values can hold personal data, so only rendered text is recorded, never input values.
    text: el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? undefined : clip((el as HTMLElement).innerText ?? el.textContent),
    testId: el.getAttribute('data-testid') ?? undefined,
    components: reactComponents(el),
    rect: { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), w: Math.round(r.width), h: Math.round(r.height) },
    viewport: { w: innerWidth, h: innerHeight },
  };
}

const sameText = (el: Element, a: Anchor) => !a.text || clip((el as HTMLElement).innerText ?? el.textContent) === a.text;

/**
 * Find the element a comment was left on. For an open comment it will not guess: if the selector now points at different
 * text and no single element with the original tag and text exists, the comment is shown as detached.
 */
export function locate(a: Anchor, changed = false): Element | null {
  let el: Element | null = null;
  try { el = document.querySelector(a.selector); } catch { /* selector no longer valid */ }
  if (el && !el.closest('pagepass-root') && sameText(el, a)) return el;
  // After a fix the text is expected to differ, so the same kind of element in the same place is accepted.
  if (changed && el && !el.closest('pagepass-root') && el.tagName.toLowerCase() === a.tag) return el;
  if (!a.text) return null;
  const hits = [...document.querySelectorAll(a.tag)].filter((e) => !e.closest('pagepass-root') && sameText(e, a));
  return hits.length === 1 ? hits[0] : null;
}
