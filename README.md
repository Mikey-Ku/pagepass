# pagepass

**Review every page of a running web app, leave comments on the real elements, and hand them to Claude Code while you keep reviewing.**

Status: early, and not on npm yet. Tried by one person on two Next.js 16 apps: the small demo in `examples/demo` and one private app. What has been measured is what it costs to run, below. Codex support is written but has never been run. See [Limits](#limits).

![pagepass on the demo app: page list with review progress on the left, a comment with before and after pictures and a list of page states on the right, and the review bar at the bottom](docs/review.png)

The picture shows the demo app after Claude Code fixed one comment on the events page. The fix is waiting for a person to click "Looks right", and the page still has one state to check, so it does not count as reviewed yet.

## What it costs to run

Measured on the demo app on one laptop by `node scripts/measure.mjs`, which writes [docs/results.md](docs/results.md).

| What | Result | Compared with | Sample |
|---|---|---|---|
| Page request through pagepass, median | 9.3 ms | 9.2 ms straight to the dev server | 200 requests each, 5 pages |
| Script added to each page | 94.6 kB (32.0 kB gzipped) | 0 without pagepass | 1 file |
| Pages found by the scan | 5 | 5 page files on disk | 1 app |

## What it does

1. Reads your Next.js `app/` folder and lists every page, including ones no link points to.
2. Opens your running app with a small review bar on top. None of your app's source files are changed; review history goes into a `.pagepass/` folder in the repository.
3. You press `C`, click any element, and write what should change. For copy edits you can type the new wording.
4. You send a page's comments to Claude Code or Codex. It works in the background, one task at a time, and you move on to the next page.
5. When the agent says it is done, the comment waits for you with a before and an after picture of the element. Only you can mark it "looks right".
6. Each page has a status you set by hand: approved, reviewed (looked at, no decision yet), changes requested, blocked, out of scope. The bar shows how many pages are reviewed out of how many are in scope.
7. If a file a page depends on changes after you approved it, the page is flagged as changed and stops counting as reviewed.
8. A goal can ask for every page to be checked at phone width too. A page then counts only when it has a decision at both widths.
9. A page can list states that one look does not cover, such as an empty list, an error, or another signed-in role. The page counts only when each one is ticked.

![Comment mode: the side panels are hidden, one element is picked, and a small form asks what should change](docs/comment.png)

## Use it

It is not on npm yet, so build it from a clone first (Node 20 or newer):

```bash
git clone <this repository> pagepass
cd pagepass && npm install && npm run build
```

Try it on the demo app that comes with it. You need two terminals, both in `pagepass/examples/demo`:

```bash
# terminal 1: a five-page Next.js app on http://localhost:3100
npm install && npm run dev

# terminal 2: pagepass on top of it, then open http://localhost:4400
node ../../dist/cli.js --url http://localhost:3100
```

On your own app: start its dev server as usual, then run pagepass in the app folder (the one that contains `app/` or `src/app/`):

```bash
node /path/to/pagepass/dist/cli.js                 # app on http://localhost:3000, review on http://localhost:4400
node /path/to/pagepass/dist/cli.js --url http://localhost:5173 --port 4500
```

| Option | What it does |
|---|---|
| `--private` | Keeps `.pagepass` out of `git status` on this machine |
| `--no-shots` | No before and after pictures |
| `--isolate` | Agents work in a separate copy; you apply their changes |
| `--export` | Prints the whole review as Markdown and exits |

Press `C` once and comment mode stays on until `Esc`. In it you can:

- click an element to comment on it
- click open ground (or hold Alt and click) to pin a spot
- drag to mark an area
- pick "Whole page" in the blue strip for a note with no pin

Enter saves a comment and Shift+Enter starts a new line. Clicking the next thing saves what you have written.

The "All open" tab lists every waiting comment grouped by page. Tick comments from any number of pages and send them to the agent as one task.

When you write a comment you pick what kind it is (visual, layout, content, interaction, bug); the agent is told the kind. The Feedback button on the bar opens the comments for the current page. Send and Copy are at the bottom of that panel whenever the page has open comments.

Keys: `C` comment, `A` approve this page, `N` next page that needs review, `[` pages panel, `]` comments and agents panel, `Esc` cancel. Keys are ignored while you type in a field.

## How review coverage is counted

A page counts as reviewed only when a person set its status and nothing it depends on has changed since. Visiting a page, an agent finishing a task, and a page with zero comments do not count.

| Status | In the required total | Counts as reviewed |
|---|---|---|
| Not reviewed | yes | no |
| Reviewed, changes requested, approved | yes | yes |
| Any of those, but its files changed since | yes | no |
| Reviewed at one width when the goal asks for desktop and phone | yes | no |
| Reviewed, with a listed state not ticked yet | yes | no |
| Blocked | yes | no |
| Out of scope | no | no |

In the page list, "reviewed only" means reviewed but not approved, and "part checked" means the page has a decision but is missing a width or a state.

"Changed since" works like this: when you set a status, pagepass records the Git commit and the page's local files (the page, the layouts above it, and everything they import, followed through `tsconfig` path aliases). Later it compares those files against that commit. Committing review history never marks a page as changed, because `.pagepass/` is not part of any page.

## Where the data lives, and working with other people

```
.pagepass/
  events/<your-name>.jsonl   review history: comments, statuses, tasks. Safe to commit.
  local/                     agent output and screenshots on this machine. Ignored by Git
                             (pagepass writes a .gitignore inside .pagepass for this).
```

History is an append-only log with one file per reviewer. Two people can comment on their own machines, commit, and merge without conflicts, because they never write to the same file. Everyone's state is rebuilt from all files in the same order.

What Git can and cannot do here: it shares history after a pull. It does not lock tasks in real time, so two people could send the same comment to an agent before they sync. Names come from `git config user.name` and are not verified.

Nothing is committed for you. Use `--private` if you do not want the folder to show up in `git status` at all.

## Agents

pagepass runs the agent's own command line tool in your repository: `claude -p` with file edits allowed and the shell turned off, or `codex exec --full-auto`. With no shell, Claude Code cannot commit, push or install anything during a review task. Codex has no such restriction here: it runs in its own `--full-auto` sandbox and is only told not to commit. The task is built from your comments by plain code, with fixed rules: change only what was asked, do not commit or push, ask a question instead of guessing. The agent's replies stream into the Agents panel, and you can answer a question or send a follow-up there.

An agent only starts when you click Send. The Copy button gives you the same feedback as text for any other tool.

### Keeping agents out of your files

By default the agent edits the files your dev server shows, so you see the fix as soon as it lands. With `--isolate` it works in a separate Git worktree instead. The worktree starts from your last commit plus your uncommitted changes to tracked files. When the agent finishes, the Agents panel shows its changes as a diff with two buttons: "Apply to my files" and "Discard". Nothing in your working tree changes until you apply. No branch is created and nothing is committed.

![An isolated run: the Agents panel shows the proposed diff for the events page, waiting to be applied](docs/isolate.png)

### From an agent you already have open

`pagepass mcp` is a Model Context Protocol (MCP) server over stdio. It lets a Claude Code or Codex session read the review and report back:

```bash
claude mcp add pagepass -- node /path/to/pagepass/dist/cli.js mcp --dir /path/to/your/app
```

| Tool | What it does |
|---|---|
| `list_feedback` | Comments waiting for a fix, with the page, element and requested change |
| `mark_implemented` | Says a fix was made. The comment then waits for the reviewer, the same as with Send |
| `ask_reviewer` | Leaves a question under a comment |
| `review_status` | The goal and the counts |

There is no tool that verifies a comment or approves a page. The review page updates by itself when an agent writes through MCP or when you pull someone else's history.

## Privacy

- Runs on `127.0.0.1` only. No account, no telemetry, nothing uploaded by pagepass.
- Sending comments to an agent shares them, and whatever files the agent reads, with that agent's provider.
- A comment records the element's tag, selector, visible text (first 90 characters), React component names and size. It never records form values or cookies.
- Before and after pictures are drawn in your browser from the page itself and saved under `.pagepass/local/shots/`, which Git ignores. They are not sent to the agent. A picture can show whatever was on screen around the element, so turn them off with `--no-shots` when reviewing pages with private data you do not want on disk.
- The fonts (Inter and Geist Mono, both SIL Open Font License) are served by pagepass, not fetched from the internet.
- Your app's security headers are passed through unchanged.

## Limits

- Route discovery is Next.js App Router only (through [next-list](https://github.com/pablolizardo/next-list)). Other apps still work, but you add pages as you visit them.
- Codex support is written from its documentation and has not been run yet. Codex was not installed on the machine this was built on.
- Before and after pictures are redrawn from the DOM, so they can differ slightly from the real page (video, canvas and cross-origin images may be blank). Very large elements are skipped.
- Without `--isolate`, agents edit the same working tree your dev server shows, so a page can hot reload under you. With it, files Git does not track yet are not copied into the agent's worktree. Tasks run one at a time in both modes.
- Two widths only: desktop, and phone (under 640px). You resize the window or use the browser's device mode yourself.
- The side panels sit on top of the page. They hide while you pick an element, and `[` and `]` toggle them.
- The "changed since" check follows static imports only. A change that reaches a page through a package update, a computed import or data is not detected.
- A page with a `script-src` Content Security Policy that does not allow same-origin scripts will not load the review bar.
- Sign-in flows that redirect to a hard-coded `localhost:3000` land outside the review address. Go back to the review address afterwards; cookies are shared.
- Dynamic routes such as `/jobs/[jobId]` need you to open one real example before they can be reviewed.
- Page states are a checklist you write and tick by hand. pagepass does not put the page into an empty or error state for you.

## Development

```bash
npm install
npm test         # vitest, 19 tests: coverage counts, merging two reviewers, change detection, widths, page states, MCP tools
npm run build    # dist/cli.js, dist/client.js, dist/fonts
```

```
src/shared.ts        event types, state rebuild, coverage counts, route matching
src/server/          cli (proxy, API, agent queue), repo (pages, change detection), agents, isolate, mcp, store, export
src/client/          the review bar: main, styles, icons, element anchors, screenshots
examples/demo/       a small Next.js app to try it on
scripts/measure.mjs  writes docs/results.json and docs/results.md
test/                unit tests
```

MIT license.
