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
  return parts.join(' > ');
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
