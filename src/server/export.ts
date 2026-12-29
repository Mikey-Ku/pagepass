import type { Comment, Coverage, PageView, Session, Task } from '../shared';

interface View { project: { name?: string; branch: string | null }; session: Session | null; pages: PageView[]; coverage: Coverage; comments: Comment[]; tasks: Task[] }

/** A plain Markdown report someone can read on GitHub or paste into any coding agent. */
export function exportMarkdown(v: View): string {
  const c = v.coverage, L: string[] = [];
  L.push(`# Review of ${v.project.name ?? 'app'}`, '');
  if (v.session) L.push(`Goal: ${v.session.goal}${v.session.scope ? ` (scope: ${v.session.scope})` : ''}`, '');
  L.push(`Branch: ${v.project.branch ?? 'unknown'}`, '');
  L.push(`- Pages in scope: ${c.required}${c.excluded ? ` (${c.excluded} marked out of scope)` : ''}`);
  L.push(`- Reviewed: ${c.reviewed}/${c.required}`, `- Approved: ${c.approved}/${c.required}`);
  L.push(`- Changed since review: ${c.stale}`, `- Blocked: ${c.blocked}`, `- Never reviewed: ${c.unreviewed}`);
  L.push(`- Open comments: ${c.openComments}`, `- Fixes waiting for a human check: ${c.toVerify}`, '');
  for (const p of v.pages.filter((p) => p.inScope)) {
    const cs = v.comments.filter((x) => x.route === p.route);
    if (!cs.length && p.status === 'unreviewed') continue;
    L.push(`## ${p.route}`, '', `Status: ${p.status}${p.by ? ` by ${p.by}` : ''}${p.stale ? ' (source changed since)' : ''}${p.file ? `  \nSource: \`${p.file}\`` : ''}`);
    if (p.note) L.push(`Note: ${p.note}`);
    if (p.stale?.files.length) L.push(`Changed files: ${p.stale.files.map((f) => `\`${f}\``).join(', ')}`);
    L.push('');
    for (const x of cs) {
      L.push(`- **${x.status}** (${x.category}) ${x.text} (${x.author})`);
      if (!x.anchor) L.push('  - about the whole page');
      if (x.anchor) L.push(`  - ${x.anchor.kind === 'point' ? 'spot in' : x.anchor.kind === 'area' ? 'area in' : 'element:'} \`${x.anchor.selector}\`${x.anchor.text ? `, text "${x.anchor.text}"` : ''}${x.anchor.components?.length ? `, component ${x.anchor.components[0]}` : ''}`);
      if (x.replacement) L.push(`  - replace "${x.selectedText ?? ''}" with "${x.replacement}"`);
      for (const r of x.replies) L.push(`  - ${r.by}: ${r.text}`);
    }
    L.push('');
  }
  const never = v.pages.filter((p) => p.inScope && p.status === 'unreviewed');
  if (never.length) L.push('## Never reviewed', '', ...never.map((p) => `- ${p.route}`), '');
  return L.join('\n');
}
