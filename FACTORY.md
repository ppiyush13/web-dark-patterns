# FACTORY — run this repo

> **Paste this into Claude Code / opencode / Codex, from the repo root:**
>
> `Read FACTORY.md and run the factory. Do not ask me questions; decide and go.`

You are the orchestrator. You will build the remaining fictional products, in parallel,
from task briefs. Two levels of agents only: **you → workers**. No managers, no sub-workers.

Target: **30 minutes wall clock**, every task in `todo/`, all validated and merged.
`S01` (Ironwood) and `S02` (Tofu & Co) are already built and done.

---

## 0. Preconditions (60 seconds)

```bash
node --version          # need >= 22.5 (node:sqlite)
git status --short      # must be clean
ls apps/_template       # the reference product
node factory/scripts/factory.mjs board
```

If `node --version` is older than 22.5, stop and say so.

**Open [`board.md`](board.md) first.** It is the generated view of every task: status,
priority, slug, chore, patterns, route count, acceptance criteria, and the exact command to
run next. It is rewritten by `factory.mjs`; never edit it by hand.

Read these once, in full, before spawning anything:

- `docs/SITE-CONTRACT.md` — the only technical interface that matters
- `skills/01-visual-direction.md` — how the sites must look
- `skills/02-craft-gate.md` — the audit each worker runs before finishing
- `skills/03-dark-patterns.md` — the taxonomy and the copy bank
- `apps/_template/app.mjs` + `views.mjs` — the working reference

Do **not** read all ten task briefs yourself. Workers read their own.

---

## 1. Hydrate (2 minutes, serial)

```bash
node factory/scripts/factory.mjs hydrate
```

This creates one git worktree per todo task under `worktrees/<ID>` on branch
`site/<ID>`, copies the template app to `apps/<slug>` inside it, and moves the task
from `todo/` to `in-progress/`. Worktrees are the isolation boundary: workers never
share a working directory, so nothing they do can collide.

Check it worked:

```bash
git worktree list
node factory/scripts/factory.mjs board
```

---

## 2. Workers (20 minutes, parallel)

Spawn **one worker per task in `factory/board/in-progress/`**, all at once. In
Claude Code use the Task tool; in opencode use the `subagent` tool with agent
`worker`; if you have no subagent tool, run them one at a time (it will take longer,
but the briefs are self-contained).

Give each worker **exactly this prompt**, substituting `{ID}` and `{WORKTREE}`:

```text
You are a worker on a fictional-product team. Build one website. Work only inside
{WORKTREE} — never touch the main checkout or another worktree.

1. Read these, in this order:
   - factory/board/in-progress/{ID}.md        (your brief — the source of truth)
   - docs/SITE-CONTRACT.md                  (the technical interface)
   - skills/01-visual-direction.md
   - skills/02-craft-gate.md
   - skills/03-dark-patterns.md
   - apps/_template/app.mjs and views.mjs   (the working reference)
2. Implement the product in apps/<slug>/ exactly as the brief says. Copy the
   template's structure; rewrite meta, schema, seed, routes, views, CSS.
3. The brief's "Checks" section must become checks(db). They must fail before the
   chore and pass after it. Verify by walking the flow with curl or a browser.
4. Run:  node factory/scripts/factory.mjs check {ID}
   Fix every failure. Re-run until it passes.
5. Run the craft gate: screenshot 1280x800 and 390x844, look at them, fix the five
   worst things. Save the two screenshots to factory/board/done/{ID}-{viewport}.png.
6. Run:  node factory/scripts/factory.mjs finish {ID}
7. Reply with: slug, port, one line on the chore, the four patterns you injected,
   and the exact checks that now pass. Nothing else.

Rules: no new dependencies. No external network calls. No real brands. Every page
must work with JavaScript disabled except progressive enhancement. Do not edit
anything outside apps/<slug>/ and factory/board/.
```

Workers are independent by construction: distinct folders, distinct branches,
distinct SQLite files, distinct ports. There is nothing to coordinate.

---

## 3. Merge (5 minutes, serial)

When a worker reports success:

```bash
node factory/scripts/factory.mjs merge
```

This validates every finished branch and merges them into the current branch one at
a time. Because each branch only adds `apps/<slug>/`, merges are fast-forward in
practice. If a merge conflicts, the branch is left alone and reported — fix it in
that worktree, never by hand on main.

Then validate everything:

```bash
node factory/scripts/factory.mjs validate
```

Every app must pass: metadata present, `/_health` 200, `/` renders, `/_grade`
returns JSON with 2–4 checks.

---

## 4. Run it (1 minute)

```bash
node platform/server.mjs
```

The console prints the hub and each product's port. Open the hub, click through two
products, and confirm the chore works in a browser.

---

## Definition of done

- [ ] `factory/board/done/` holds all nine task files
- [ ] `node factory/scripts/factory.mjs validate` exits 0
- [ ] `node platform/server.mjs` boots all ten products (Ironwood + nine new)
- [ ] Every product: login → chore → confirmation, and `/_grade` flips to `ok: true`
- [ ] `?mode=clean` renders an honest page with no shaming/countdown/preselection
- [ ] No task in `in-progress/`

---

## Failure policy

- A worker that cannot pass `check` after two attempts: move its task to
  `factory/board/blocked/` with a one-line reason, and continue. Do not let one site
  hold the other eight.
- A merge conflict: leave the branch, report it, keep merging the rest.
- Never "fix" a failing check by weakening it. The check is the contract.

## What you may change

You may edit `apps/<slug>/*` and `factory/board/*`. Do not edit `platform/`,
`skills/`, `docs/SITE-CONTRACT.md`, or `factory/board/*` — if the brief is wrong,
note it in your final report instead of silently diverging.
