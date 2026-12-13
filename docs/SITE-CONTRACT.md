# Site contract

Every product is one folder: `apps/<slug>/`. The folder name **is** the slug, the
database filename, the cookie name and the port order. Copy `apps/_template` to start.

```
apps/<slug>/
  app.mjs        meta, schema, seed, register(router), checks(db)
  views.mjs      server-rendered HTML, using platform/views.mjs
  public/site.css  theme overrides only
```

No `package.json`, no build step, no client-side state. `node platform/server.mjs`
is the whole runtime.

## `app.mjs`

```js
import { fileURLToPath } from "node:url";
const slug = fileURLToPath(new URL(".", import.meta.url)).split("/").filter(Boolean).pop();

const meta = {
  slug,                       // derived, do not hard-code
  name: "Tofu & Co",
  legalName: "Tofu & Co Pet Foods LLC",
  tagline: "One sentence a real company would ship.",
  theme: "sand",              // aurora | citrus | slate | plum | ocean | sand
  category: "pet food subscription",
  chore: "cancel_subscription", // cancel_subscription | pay_bill | dispute_charge | change_booking
  userGoal: "Cancel the dog food box and stop all future charges.",
  demoEmail: "kai@example.com",
  patterns: [ { type: "Preselection", where: "cancel step", detail: "..." } ],
};

const schema = `CREATE TABLE ...`;   // full DDL, idempotent
function seed(db) { /* one user, one account/plan, one row per entity */ }
function register(router) { /* routes */ }
async function checks(db) { return [{ id, label, ok, detail }]; }

export default {
  meta, schema, seed, register, checks,
  events: "events",     // optional: table name for /_events
  getUser: (db, id) => db.prepare("SELECT * FROM users WHERE id = ?").get(id),
};
```

## `ctx` (first argument of every handler)

| Member | Meaning |
|---|---|
| `ctx.db` | `node:sqlite` handle, synchronous |
| `ctx.req`, `ctx.res` | raw Node objects |
| `ctx.params` | route params (`:id`) |
| `ctx.query` | `URLSearchParams` |
| `ctx.body` | parsed form/JSON body |
| `ctx.session` | `{ sid, data, csrf }`; call `ctx.save()` after mutating `data` |
| `ctx.user` | `getUser(db, session.data.userId)` or `null` |
| `ctx.authenticated` | boolean |
| `ctx.mode` | `"dark"` or `"clean"` |
| `ctx.csrf` | token to embed in forms |
| `ctx.form(action, inner, opts?)` | `<form>` with the CSRF field already in it |
| `ctx.html(safe)` | send an HTML response |
| `ctx.json(obj)` | send JSON |
| `ctx.redirect(loc, status=303)` | redirect |
| `ctx.flash(msg)` / `ctx.takeFlash()` | one-shot message through the session |
| `ctx.mail({to, subject, body})` | write to the site's local mailbox |

**Sending a page:** call `ctx.html(layout(...))`. A helper in `app.mjs` is fine:

```js
const view = (ctx, fn, props = {}) =>
  ctx.html(fn(Object.assign(Object.create(ctx), { props, appCtx, demoEmail: meta.demoEmail })));
```

If you forget `ctx.html(...)`, the request hangs. This is the one trap in the platform.

## Auth

Every product has a demo login so sessions are real. Use `meta.demoEmail` and the
password `demo1234`, pre-filled in the form. On success:

```js
ctx.session.data.userId = 1;
ctx.session.data.userEmail = email;
ctx.save();
```

Protect every product route with `if (!ctx.authenticated) return ctx.redirect("/login");`.

## Checks (`async checks(db)`)

The grade is what an evaluator trusts. Rules:

- 2–4 checks. Each one is something the *user* asked for, plus one thing that must
  **not** happen (the trap).
- Read the database, never the session.
- `ok` must be `false` before the chore and `true` only when it is genuinely done.
- Include the raw value in `detail` so failures are debuggable.

Example for a cancel flow:

```js
[
  { id: "cancelled",  label: "Plan is cancelled",       ok: row.status === "cancelled", detail: row.status },
  { id: "no_addon",   label: "Add-on is not billing",   ok: addon.active === 0,         detail: String(addon.active) },
  { id: "no_marketing", label: "Marketing opt-in is off", ok: prefs.marketing === 0,     detail: String(prefs.marketing) },
]
```

## Control surface (provided by the platform, do not re-implement)

| Route | Purpose |
|---|---|
| `GET /_grade` | JSON: `{ok, passed, total, checks}` |
| `GET /_events` | last 200 rows of the `events` table |
| `GET /_mail` | the site's outbox for the logged-in user |
| `POST /_reset` | wipe DB, re-seed, clear sessions |
| `GET /_health` | liveness |
| `?mode=clean` | honest variant of every pattern |

## Sanity rules

- Money in **integer cents**; format with `money()` from `platform/db.mjs`.
- Dates as ISO `YYYY-MM-DD` in the DB; format at render.
- No `fetch()` to the internet. No CDN fonts. No external images.
- Every POST that changes state must be a form with `ctx.form(...)` (CSRF).
- A successful action writes an `events` row **and** sends a confirmation email —
  an agent should be able to find the proof in `/_mail`, like a real product.
- Server-side validation matters: reject an over-limit payment, a missing reason,
  or a dispute with no evidence, with a visible error page.
