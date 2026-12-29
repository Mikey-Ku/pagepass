# pagepass

**Review every page of a running web app, leave comments on the real elements, and hand them to Claude Code or Codex while you keep reviewing.**

Status: early. Built and tested on one Next.js 16 app. See [Limits](#limits).

`[screenshot: to add]`

## What it does

1. Reads your Next.js `app/` folder and lists every page, including ones no link points to.
2. Opens your running app with a small review bar on top. Nothing is added to your app's code.
3. You press `C`, click any element, and write what should change. For copy edits you can type the new wording.
4. You send a page's comments to Claude Code or Codex. It works in the background, one task at a time, and you move on to the next page.
5. When the agent says it is done, the comment waits for you. Only you can mark it "looks right".
6. Each page has a status you set by hand: approved, changes requested, blocked, out of scope. The bar shows how many pages are reviewed out of how many are in scope.
7. If a file a page depends on changes after you approved it, the page is flagged as changed and stops counting as reviewed.

## Use it

Start your app's dev server as usual, then in the app folder (the one that contains `app/` or `src/app/`):

```bash
npx pagepass                      # app on http://localhost:3000, review on http://localhost:4400
npx pagepass --url http://localhost:5173 --port 4500
npx pagepass --private            # keep .pagepass out of `git status` on this machine
npx pagepass --export > review.md # the whole review as Markdown
```

Not on npm yet. From a clone: `npm install && npm run build`, then run `node /path/to/pagepass/dist/cli.js` in your app folder.

Keys: `C` comment, `A` approve this page, `N` next page that needs review, `[` pages panel, `]` comments and agents panel, `Esc` cancel. Keys are ignored while you type in a field.

## How review coverage is counted

A page counts as reviewed only when a person set its status and nothing it depends on has changed since. Visiting a page, an agent finishing a task, and a page with zero comments do not count.

| Status | In the required total | Counts as reviewed |
|---|---|---|
| Not reviewed | yes | no |
| Reviewed, changes requested, approved | yes | yes |
| Any of those, but its files changed since | yes | no |
| Blocked | yes | no |
| Out of scope | no | no |

"Changed since" works like this: when you set a status, pagepass records the Git commit and the page's local files (the page, the layouts above it, and everything they import, followed through `tsconfig` path aliases). Later it compares those files against that commit. Committing review history never marks a page as changed, because `.pagepass/` is not part of any page.

## Where the data lives, and working with other people

```
.pagepass/
  events/<your-name>.jsonl   review history: comments, statuses, tasks. Safe to commit.
  local/                     agent output on this machine. Ignored by Git.
```

History is an append-only log with one file per reviewer. Two people can comment on their own machines, commit, and merge without conflicts, because they never write to the same file. Everyone's state is rebuilt from all files in the same order.

What Git can and cannot do here: it shares history after a pull. It does not lock tasks in real time, so two people could send the same comment to an agent before they sync. Names come from `git config user.name` and are not verified.

Nothing is committed for you. Use `--private` if you do not want the folder to show up in `git status` at all.

## Agents

pagepass runs the agent's own command line tool in your repository: `claude -p` with file edits allowed, or `codex exec --full-auto`. The task is built from your comments by plain code, with fixed rules: change only what was asked, do not commit or push, ask a question instead of guessing. The agent's replies stream into the Agents panel, and you can answer a question or send a follow-up there.

An agent only starts when you click Send. The Copy button gives you the same feedback as text for any other tool.

## Privacy

- Runs on `127.0.0.1` only. No account, no telemetry, nothing uploaded by pagepass.
- Sending comments to an agent shares them, and whatever files the agent reads, with that agent's provider.
- A comment records the element's tag, selector, visible text (first 90 characters), React component names and size. It never records form values, cookies or screenshots.
- Your app's security headers are passed through unchanged.

## Limits

- Route discovery is Next.js App Router only (through [next-list](https://github.com/pablolizardo/next-list)). Other apps still work, but you add pages as you visit them.
- Codex support is written from its documentation and has not been run yet.
- No screenshots and no before/after comparison yet.
- Agents edit the same working tree your dev server shows, so a page can hot reload under you. Tasks run one at a time.
- The "changed since" check follows static imports only. A change that reaches a page through a package update, a computed import or data is not detected.
- A page with a `script-src` Content Security Policy that does not allow same-origin scripts will not load the review bar.
- Sign-in flows that redirect to a hard-coded `localhost:3000` land outside the review address. Go back to the review address afterwards; cookies are shared.
- Dynamic routes such as `/jobs/[jobId]` need you to open one real example before they can be reviewed.
- States inside a page (empty, loading, error, roles, mobile) are not tracked separately yet.

## Development

```bash
npm install
npm test         # vitest
npm run build    # dist/cli.js and dist/client.js
```

MIT license.
