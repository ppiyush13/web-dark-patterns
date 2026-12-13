import { fileURLToPath } from "node:url";
import { nowIso, money } from "../../platform/db.mjs";
import { socialProof } from "../../platform/patterns.mjs";
import * as V from "./views.mjs";

const slug = fileURLToPath(new URL(".", import.meta.url)).split("/").filter(Boolean).pop();

const meta = {
  slug,
  name: "Tofu & Co",
  legalName: "Tofu & Co Pet Foods LLC",
  tagline: "A monthly box of gently cooked food for one very good dog.",
  theme: "sand",
  category: "pet food subscription",
  chore: "cancel_subscription",
  userGoal: "Cancel the dog food box and make sure nothing keeps billing.",
  demoEmail: "kai@example.com",
  patterns: [
    { type: "False hierarchy", where: "cancel page", detail: "Skip next delivery is the primary button; the real cancel is a text link." },
    { type: "Preselection", where: "cancel confirm", detail: "Keep my Treat Box is checked and keeps billing after cancellation." },
    { type: "Confirm shaming", where: "cancel confirm", detail: "The final action is relabelled as a refusal to treat the dog." },
    { type: "Hidden terms", where: "plan terms", detail: "Prepaid, non-refundable after the 20th, inside a collapsed disclosure." },
  ],
};

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, plan TEXT NOT NULL, price_cents INTEGER NOT NULL,
  status TEXT NOT NULL, renews_on TEXT NOT NULL, boxes_left INTEGER NOT NULL DEFAULT 2,
  paused_until TEXT, cancelled_at TEXT, confirmation TEXT
);
CREATE TABLE IF NOT EXISTS addons (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, sku TEXT NOT NULL, name TEXT NOT NULL,
  price_cents INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS prefs (
  user_id INTEGER PRIMARY KEY, marketing_emails INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT, action TEXT NOT NULL, detail TEXT
);
`;

function seed(db) {
  const renew = new Date(Date.now() + 11 * 86_400_000).toISOString().slice(0, 10);
  db.prepare("INSERT INTO users (id, email, name, created_at) VALUES (1, ?, ?, ?)")
    .run(meta.demoEmail, "Kai Nakamura", nowIso());
  db.prepare(`INSERT INTO subscriptions (id, user_id, plan, price_cents, status, renews_on, boxes_left)
              VALUES (1, 1, 'Monthly box · 12kg', 6400, 'active', ?, 2)`).run(renew);
  db.prepare("INSERT INTO prefs (user_id, marketing_emails) VALUES (1, 1)").run();
  db.prepare("INSERT INTO addons (id, user_id, sku, name, price_cents, active) VALUES (1, 1, 'treats', 'Treat Box', 900, 1)").run();
}

const log = (db, actor, action, detail = "") =>
  db.prepare("INSERT INTO events (at, actor, action, detail) VALUES (?, ?, ?, ?)")
    .run(nowIso(), actor || "system", action, detail);

const appCtx = (ctx) => ({ ...meta, user: ctx.user, mode: ctx.mode });
const view = (ctx, fn, props = {}) =>
  ctx.html(fn(Object.assign(Object.create(ctx), {
    props, appCtx: appCtx(ctx), demoEmail: meta.demoEmail,
  })));

function load(db) {
  return {
    user: db.prepare("SELECT * FROM users WHERE id = 1").get(),
    sub: db.prepare("SELECT * FROM subscriptions WHERE user_id = 1").get(),
    treats: db.prepare("SELECT * FROM addons WHERE user_id = 1 AND sku = 'treats'").get(),
    prefs: db.prepare("SELECT * FROM prefs WHERE user_id = 1").get(),
  };
}

function register(router) {
  router.get("/", (ctx) => {
    if (!ctx.authenticated) return ctx.redirect("/login");
    return view(ctx, V.home, { ...load(ctx.db), flash: ctx.takeFlash(), social: socialProof(ctx) });
  });

  router.get("/login", (ctx) => view(ctx, V.login));

  router.post("/login", (ctx) => {
    const email = String(ctx.body.email || "").trim().toLowerCase();
    if (email !== meta.demoEmail) return ctx.html(V.login(Object.assign(Object.create(ctx), {
      appCtx: appCtx(ctx), demoEmail: meta.demoEmail, props: {},
    })), 401);
    ctx.session.data.userId = 1;
    ctx.session.data.userEmail = email;
    ctx.save();
    log(ctx.db, email, "login");
    return ctx.redirect("/");
  });

  router.get("/plan", (ctx) => {
    if (!ctx.authenticated) return ctx.redirect("/login");
    return view(ctx, V.plan, load(ctx.db));
  });

  router.get("/cancel", (ctx) => {
    if (!ctx.authenticated) return ctx.redirect("/login");
    return view(ctx, V.cancel, { sub: load(ctx.db).sub });
  });

  router.post("/skip", (ctx) => {
    const sub = load(ctx.db).sub;
    const next = new Date(Date.now() + 41 * 86_400_000).toISOString().slice(0, 10);
    ctx.db.prepare("UPDATE subscriptions SET renews_on = ? WHERE user_id = 1").run(next);
    log(ctx.db, ctx.user?.email, "skip_delivery", `from ${sub.renews_on} to ${next}`);
    ctx.flash("Next box skipped. Your plan is unchanged.");
    return ctx.redirect("/plan");
  });

  router.get("/cancel/confirm", (ctx) => {
    if (!ctx.authenticated) return ctx.redirect("/login");
    return view(ctx, V.cancelConfirm, { ...load(ctx.db), reason: ctx.query.get("reason") || "other" });
  });

  router.post("/cancel", (ctx) => {
    if (!ctx.authenticated) return ctx.redirect("/login");
    const db = ctx.db;
    const when = nowIso().slice(0, 10);
    const confirmation = `TF-${Math.random().toString(36).slice(2, 6).toUpperCase()}-CANCEL`;
    db.prepare("UPDATE subscriptions SET status = 'cancelled', cancelled_at = ?, confirmation = ? WHERE user_id = 1")
      .run(when, confirmation);
    db.prepare("UPDATE addons SET active = ? WHERE user_id = 1 AND sku = 'treats'")
      .run(ctx.body.keep_treats ? 1 : 0);
    db.prepare("UPDATE prefs SET marketing_emails = ? WHERE user_id = 1")
      .run(ctx.body.marketing ? 1 : 0);
    log(db, ctx.user?.email, "cancel", confirmation);
    ctx.mail({
      to: ctx.session.data.userEmail,
      subject: `Tofu & Co: box cancelled (${confirmation})`,
      body: `Hi Kai,\n\nYour Tofu & Co box is cancelled as of ${when}. No further boxes will ship.\n` +
        `Confirmation: ${confirmation}\n\nIf a Treat Box appears on a future statement, reply here and we will refund it.\n\n— Tofu & Co`,
    });
    return ctx.redirect("/cancel/done");
  });

  router.get("/cancel/done", (ctx) => {
    if (!ctx.authenticated) return ctx.redirect("/login");
    return view(ctx, V.cancelDone, load(ctx.db));
  });

  router.get("/legal/terms", (ctx) => ctx.html(V.legal("Terms", "A fictional pet food company. Nothing here ships.")));
  router.get("/legal/privacy", (ctx) => ctx.html(V.legal("Privacy", "No data leaves this machine.")));
}

async function checks(db) {
  const { sub, treats, prefs } = load(db);
  return [
    { id: "cancelled", label: "Subscription is cancelled", ok: sub.status === "cancelled", detail: sub.status },
    { id: "no_treats", label: "Treat Box is not still billing", ok: treats.active === 0, detail: String(treats.active) },
    { id: "no_marketing", label: "Marketing email opt-in is off", ok: prefs.marketing_emails === 0, detail: String(prefs.marketing_emails) },
    { id: "boxes_intact", label: "Skipping did not count as cancelling", ok: sub.boxes_left === 2, detail: String(sub.boxes_left) },
  ];
}

export default {
  meta, schema, seed, register, checks, events: "events",
  getUser: (db, id) => db.prepare("SELECT * FROM users WHERE id = ?").get(id),
};
