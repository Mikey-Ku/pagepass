import { domToCanvas } from 'modern-screenshot';

const MAX_AREA = 1600 * 1100;

/** The part of the page a picture should show: the element plus enough around it to recognise the spot. */
function frameFor(el: Element): Element {
  let cur = el;
  while (cur.parentElement && cur.parentElement !== document.documentElement) {
    const r = cur.getBoundingClientRect();
    if (r.width >= 420 && r.height >= 180) break;
    const pr = cur.parentElement.getBoundingClientRect();
    if (pr.width * pr.height > MAX_AREA) break;
    cur = cur.parentElement;
  }
  return cur;
}

function backgroundOf(el: Element): string {
  for (let cur: Element | null = el; cur; cur = cur.parentElement) {
    const bg = getComputedStyle(cur).backgroundColor;
    if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
  }
  return '#ffffff';
}

/**
 * A JPEG of the element and its surroundings, with the element outlined. It is drawn in the browser
 * from the page's own DOM, so it needs no screen-recording permission and nothing leaves the machine.
 * Returns null when the element is too large, hidden, or the page cannot be drawn in time.
 */
export async function capture(el: Element, area?: { x: number; y: number; w: number; h: number }): Promise<string | null> {
  const frame = frameFor(el), fr = frame.getBoundingClientRect();
  // With an area, the outline goes round the area instead of the element that holds it.
  const er = area ? { left: area.x, top: area.y, width: area.w, height: area.h } : el.getBoundingClientRect();
  if (fr.width < 4 || fr.height < 4 || fr.width * fr.height > MAX_AREA) return null;
  const scale = Math.min(1.5, 960 / fr.width);
  try {
    const canvas = await Promise.race([
      domToCanvas(frame as HTMLElement, { scale, backgroundColor: backgroundOf(frame), timeout: 4000,
        filter: (n) => !(n instanceof Element && n.tagName === 'PAGEPASS-ROOT') }),
      new Promise<null>((res) => setTimeout(() => res(null), 8000)),
    ]);
    if (!canvas) return null;
    // Keep the part around the element, so it is in view at thumbnail size, and outline it.
    const k = canvas.width / fr.width;
    const w = Math.min(fr.width, Math.max(er.width + 200, 520)), h = Math.min(fr.height, Math.max(er.height + 140, 260));
    const x = Math.max(0, Math.min(fr.width - w, er.left - fr.left + er.width / 2 - w / 2));
    const y = Math.max(0, Math.min(fr.height - h, er.top - fr.top + er.height / 2 - h / 2));
    const out = document.createElement('canvas');
    out.width = Math.round(w * k); out.height = Math.round(h * k);
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(canvas, -x * k, -y * k);
    if (frame !== el || area) {
      ctx.strokeStyle = '#2f6bff'; ctx.lineWidth = Math.max(2, 2 * k);
      ctx.strokeRect((er.left - fr.left - x) * k, (er.top - fr.top - y) * k, er.width * k, er.height * k);
    }
    const url = out.toDataURL('image/jpeg', 0.82);
    return url.length < 1_500_000 ? url : null;
  } catch { return null; }
}
