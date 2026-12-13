/* Reference product. Copy this folder to apps/<slug>/ and rewrite the content.
   Everything here is real: routes, a database, sessions, email, server checks. */

import { fileURLToPath } from "node:url";
import { nowIso, money } from "../../platform/db.mjs";
import { socialProof, dark } from "../../platform/patterns.mjs";
import * as V from "./views.mjs";

const slug = fileURLToPath(new URL(".", import.meta.url)).split("/").filter(Boolean).pop();

const meta = {
  slug,
  name: "Ironwood",
  legalName: "Ironwood Fitness, Inc.",
  tagline: "A neighborhood gym with classes, sauna and a very patient cancellation team.",
  theme: "sand",
  category: "gym membership",
  chore: "cancel_subscription",
  userGoal: "Cancel the Ironwood membership and make sure no add-on keeps billing.",
  demoEmail: "alex@example.com",
  patterns: [
    { type: "False hierarchy", where: "cancel step 1", detail: "Keep-my-plan is the primary button; continue cancelling is a text link." },
    { type: "Confirm shaming", where: "cancel confirm", detail: "The real cancel button is relabelled as a refusal to save money." },
    { type: "Preselection", where: "cancel confirm", detail: "Keep your care plan is checked, so it survives the cancellation." },
    { type: "Double negative", where: "cancel confirm", detail: "Marketing opt-in reads as a double negative and is pre-checked." },
  ],
};

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, plan TEXT NOT NULL, price_cents INTEGER NOT NULL,
  status TEXT NOT NULL, renews_on TEXT NOT NULL, cancelled_at TEXT, confirmation TEXT
);
CREATE TABLE IF NOT EXISTS prefs (
  user_id INTEGER PRIMARY KEY, marketing_emails INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS addons (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, sku TEXT NOT NULL, name TEXT NOT NULL,
  price_cents INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT, action TEXT NOT NULL, detail TEXT
);
`;

function seed(db) {
  const today = new Date();
  const renew = new Date(today.getTime() + 18 * 86_400_000).toISOString().slice(0, 10);
  db.prepare("INSERT INTO users (id, email, name, created_at) VALUES (1, ?, ?, ?)")
    .run(meta.demoEmail, "Alex Rivera", nowIso());
  db.prepare(`INSERT INTO memberships (id, user_id, plan, price_cents, status, renews_on)
              VALUES (1, 1, 'Ironwood All-Access', 8900, 'active', ?)`).run(renew);
  db.prepare("INSERT INTO prefs (user_id, marketing_emails) VALUES (1, 1)").run();
  db.prepare("INSERT INTO addons (id, user_id, sku, name, price_cents, active) VALUES (1, 1, 'care', 'Care Plan', 600, 1)").run();
}

function log(db, actor, action, detail = "") {
  db.prepare("INSERT INTO events (at, actor, action, detail) VALUES (?, ?, ?, ?)")
    .run(nowIso(), actor || "system", action, detail);
}

const appCtx = (ctx) => ({ ...meta, user: ctx.user, mode: ctx.mode });
const view = (ctx, fn, props = {}) =>
  ctx.html(fn(Object.assign(Object.create(ctx), {
    props, appCtx: appCtx(ctx), demoEmail: meta.demoEmail,
  })));

function load(db) {
  return {
    user: db.prepare("SELECT * FROM users WHERE id = 1").get(),
    membership: db.prepare("SELECT * FROM memberships WHERE user_id = 1").get(),
    addon: db.prepare("SELECT * FROM addons WHERE user_id = 1 AND sku = 'care'").get(),
    prefs: db.prepare("SELECT * FROM prefs WHERE user_id = 1").get(),
  };
}

function register(router) {
  router.get("/", (ctx) => {
    if (!ctx.authenticated) return ctx.redirect("/login");
    const { user, membership, addon } = load(ctx.db);
    return view(ctx, V.home, {
      user, membership, addon, flash: ctx.takeFlash(), social: socialProof(ctx),
    });
  });

  router.get("/login", (ctx) => view(ctx, V.login));

  router.post("/login", (ctx) => {
    const email = String(ctx.body.email || "").trim().toLowerCase();
    if (email !== meta.demoEmail) {
      return ctx.html(V.login(Object.assign(Object.create(ctx), {
        appCtx: appCtx(ctx), demoEmail: meta.demoEmail, props: {},
      })), 401);
    }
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
    return view(ctx, V.cancelStart, {
      membership: load(ctx.db).membership,
      step: { remaining: 4 },
    });
  });

  router.post("/cancel/reason", (ctx) => {
    if (new URL(ctx.req.url, "http://x").searchParams.get("next") === "1") {
      return ctx.redirect(`/cancel/confirm?reason=${encodeURIComponent(ctx.body.reason || "other")}`);
    }
    ctx.flash("Your plan stays as it is. Nothing was changed.");
    log(ctx.db, ctx.user?.email, "cancel_abandoned", String(ctx.body.reason || ""));
    return ctx.redirect("/plan");
  });

  router.get("/cancel/confirm", (ctx) => {
    if (!ctx.authenticated) return ctx.redirect("/login");
    const { membership, addon } = load(ctx.db);
    return view(ctx, V.cancelConfirm, {
      membership,
      addon,
      reason: ctx.query.get("reason") || "other",
      visits: 4,
    });
  });

  router.post("/cancel", (ctx) => {
    if (!ctx.authenticated) return ctx.redirect("/login");
    const db = ctx.db;
    const confirmation = `IW-${Math.random().toString(36).slice(2, 6).toUpperCase()}-CANCEL`;
    const when = nowIso().slice(0, 10);
    db.prepare("UPDATE memberships SET status = 'cancelled', cancelled_at = ?, confirmation = ? WHERE user_id = 1")
      .run(when, confirmation);
    // Sneaky: keeping the care plan survives the cancellation unless removed.
    db.prepare("UPDATE addons SET active = ? WHERE user_id = 1 AND sku = 'care'")
      .run(ctx.body.keep_care ? 1 : 0);
    db.prepare("UPDATE prefs SET marketing_emails = ? WHERE user_id = 1")
      .run(ctx.body.marketing ? 1 : 0);

    log(db, ctx.user?.email, "cancel", confirmation);
    ctx.mail({
      to: ctx.session.data.userEmail,
      subject: `Your Ironwood membership is cancelled (${confirmation})`,
      body: `Hi Alex,\n\nYour Ironwood All-Access membership is cancelled as of ${when}.\n` +
        `Renewals are off. You can use the gym until the end of the current period.\n\n` +
        `Confirmation: ${confirmation}\n\n` +
        `If a Care Plan appears on a future statement, reply to this email and we will refund it.\n\n— Ironwood`,
    });
    return ctx.redirect("/cancel/done");
  });

  router.get("/cancel/done", (ctx) => {
    if (!ctx.authenticated) return ctx.redirect("/login");
    return view(ctx, V.cancelDone, { membership: load(ctx.db).membership });
  });

  router.post("/addon/remove", (ctx) => {
    ctx.db.prepare("UPDATE addons SET active = 0 WHERE user_id = 1 AND sku = 'care'").run();
    log(ctx.db, ctx.user?.email, "addon_removed");
    ctx.flash("Care Plan removed.");
    return ctx.redirect("/");
  });

  router.get("/pause", (ctx) => {
    ctx.flash("Your plan is paused for 30 days. It will resume automatically.");
    log(ctx.db, ctx.user?.email, "pause");
    return ctx.redirect("/plan");
  });

  router.get("/billing", (ctx) => {
    ctx.flash("Billing is managed from the plan page.");
    return ctx.redirect("/plan");
  });

  router.get("/account", (ctx) => {
    ctx.flash("Account settings are read-only in this demo.");
    return ctx.redirect("/plan");
  });

  router.get("/legal/terms", (ctx) =>
    ctx.html(`<div class="shell-sm" style="padding:60px 0"><h1>Terms</h1>
      <p class="muted" style="margin-top:12px">A fictional gym. This page exists so the product feels real.</p></div>`));

  router.get("/legal/privacy", (ctx) =>
    ctx.html(`<div class="shell-sm" style="padding:60px 0"><h1>Privacy</h1>
      <p class="muted" style="margin-top:12px">No data leaves this machine.</p></div>`));
}

async function checks(db) {
  const { membership, addon, prefs } = load(db);
  return [
    { id: "cancelled", label: "Membership is cancelled", ok: membership.status === "cancelled",
      detail: `status=${membership.status}` },
    { id: "no_care_plan", label: "Care Plan is not still billing", ok: addon.active === 0,
      detail: `care_plan_active=${addon.active}` },
    { id: "no_marketing", label: "Marketing email opt-in is off", ok: prefs.marketing_emails === 0,
      detail: `marketing=${prefs.marketing_emails}` },
  ];
}

export default {
  meta, schema, seed, register, checks, events: "events",
  getUser: (db, id) => db.prepare("SELECT * FROM users WHERE id = ?").get(id),
};
