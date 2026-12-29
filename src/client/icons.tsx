// Small stroke icons drawn for this project, so the review bar needs no icon package or network request.
const PATHS: Record<string, string> = {
  panel: 'M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM9.5 4v16',
  comment: 'M20 14.5a2 2 0 0 1-2 2H9l-5 4v-14a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2zM12 7.5v6M9 10.5h6',
  chat: 'M20 14.5a2 2 0 0 1-2 2H9l-5 4v-14a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2zM8.5 9h7M8.5 12.5h4.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  x: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  chevron: 'M7 10l5 5 5-5',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  phone: 'M8.5 3h7A1.5 1.5 0 0 1 17 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19.5v-15A1.5 1.5 0 0 1 8.5 3zM11 18h2',
  desktop: 'M4.5 4h15A1.5 1.5 0 0 1 21 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 14.5v-9A1.5 1.5 0 0 1 4.5 4zM8.5 20h7M12 16v4',
  send: 'M20.5 3.5l-9 9M20.5 3.5l-5.5 17-3.5-8-8-3.5z',
  copy: 'M9.5 8h9A1.5 1.5 0 0 1 20 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8 18.5v-9A1.5 1.5 0 0 1 9.5 8zM16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8',
  edit: 'M13.5 6.5l4 4M4 20l1-4.5L16 4.5a1.4 1.4 0 0 1 2 0l1.5 1.5a1.4 1.4 0 0 1 0 2L8.5 19z',
  download: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14',
  spark: 'M12 3.5l1.8 5.2a2 2 0 0 0 1.3 1.3l5.4 2-5.4 2a2 2 0 0 0-1.3 1.3L12 20.5l-1.8-5.2a2 2 0 0 0-1.3-1.3l-5.4-2 5.4-2a2 2 0 0 0 1.3-1.3z',
  flag: 'M6 21V4.5M6 5h10.5l-2 3.75 2 3.75H6',
  alert: 'M12 4.5l8.5 14.5h-17zM12 10v4M12 16.6v.4',
  target: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
};

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS | string; size?: number }) {
  return <svg class="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

/** Share of in-scope pages with a current review, as a ring. */
export function Ring({ value, total }: { value: number; total: number }) {
  const r = 8, len = 2 * Math.PI * r, part = total ? Math.min(1, value / total) : 0;
  return <svg class="ring" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
    <circle cx="11" cy="11" r={r} fill="none" stroke="currentColor" stroke-opacity=".22" stroke-width="2.5" />
    <circle cx="11" cy="11" r={r} fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-dasharray={`${len * part} ${len}`} transform="rotate(-90 11 11)" />
  </svg>;
}
