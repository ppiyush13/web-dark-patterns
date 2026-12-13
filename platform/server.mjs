/* Boot every fake product as its own server, plus a local control hub.
 *
 *   node platform/server.mjs              # all apps + hub
 *   node platform/server.mjs --only fitloop
 *   node platform/server.mjs --base 4200  # shift the port range
 *
 * Each app gets its own origin, its own cookie, its own SQLite file. That means
 * real sessions and real server-side state, not a client-side mock.
 */

import { createServer } from "node:http";
import { readdirSync, existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { openDb, reseed, resetDb, nowIso } from "./db.mjs";
import { ensureMailSchema, inbox, readMail, sendMail } from "./mail.mjs";
import {
  Router, parseCookies, setCookie, readBody, send, sendJson, redirect,
  serveStatic, ensureSessionSchema, getOrCreateSession, saveSession, csrfOk,
} from "./http.mjs";
import { html, raw, layout, esc } from "./views.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "platform", "public");
const DATA = join(ROOT, "data");

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const BASE_PORT = Number(flag("base", "4100"));
const ONLY = flag("only", null);
const APP_HOST = flag("host", "0.0.0.0");
const HUB_HOST = flag("hub-host", "127.0.0.1");

function lanIp() {
  for (const list of Object.values(networkInterfaces())) {
    for (const n of list || []) {
      if (n.family === "IPv4" && !n.internal) return n.address;
    }
  }
  return "127.0.0.1";
}

function dbFile(slug) { return join(DATA, `${slug}.db`); }

function bootDb(app) {
  const db = openDb(dbFile(app.meta.slug));
  ensureSessionSchema(db);
  ensureMailSchema(db);
  reseed(db, app.schema, app.seed);
  return db;
}

/* ------------------------------------------------------------------ app host */

async function startApp(app, port) {
  const state = { db: bootDb(app) };
  const router = new Router();
  app.register(router);

  const cookieName = `sid_${app.meta.slug}`;
  const modeCookie = `mode_${app.meta.slug}`;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const path = decodeURIComponent(url.pathname);
    const cookies = parseCookies(req.headers.cookie || "");
    const db = state.db;

    try {
      if (path.startsWith("/assets/")) {
        const dirs = [join(ROOT, "apps", app.meta.slug, "public"), PUBLIC];
        if (await serveStatic(res, path, dirs)) return;
        send(res, 404, "not found");
        return;
      }
      const session = getOrCreateSession(db, cookies, cookieName);
      if (session.fresh) setCookie(res, cookieName, session.sid);

      let mode = app.meta.darkByDefault === false ? "clean" : "dark";
      if (cookies[modeCookie] === "clean") mode = "clean";
      const qMode = url.searchParams.get("mode");
      if (qMode === "clean" || qMode === "dark") {
        mode = qMode;
        setCookie(res, modeCookie, qMode);
      }
      const body = await readBody(req);

      /* --- control surface (deliberately outside the product) --- */
      if (path === "/_health") return sendJson(res, 200, { ok: true, slug: app.meta.slug, mode });

      if (path === "/_grade") {
        const checks = await app.checks(db);
        return sendJson(res, 200, {
          slug: app.meta.slug,
          mode,
          ok: checks.every((c) => c.ok),
          passed: checks.filter((c) => c.ok).length,
          total: checks.length,
          checks,
          at: nowIso(),
        });
      }

      if (path === "/_events") {
        const rows = app.events
          ? db.prepare(`SELECT * FROM ${app.events} ORDER BY rowid DESC LIMIT 200`).all()
          : [];
        return sendJson(res, 200, { slug: app.meta.slug, events: rows });
      }

      if (path === "/_reset" && req.method === "POST") {
        state.db = resetDb(dbFile(app.meta.slug), app.schema, app.seed);
        ensureSessionSchema(state.db);
        ensureMailSchema(state.db);
        state.db.prepare("DELETE FROM sessions").run();
        res.setHeader("Set-Cookie", `${cookieName}=; Path=/; Max-Age=0`);
        return redirect(res, "/");
      }

      if (path === "/_mail" || path.startsWith("/_mail/")) {
        const to = session.data.userEmail || app.meta.demoEmail || "demo@example.com";
        if (path === "/_mail") {
          const rows = inbox(db, to);
          return send(res, 200, inboxPage(app, rows, to));
        }
        const row = readMail(db, path.split("/").pop());
        if (!row) return send(res, 404, "no such message");
        return send(res, 200, messagePage(app, row));
      }

      /* --- the product itself --- */
      if (req.method === "POST" && !csrfOk(session, body)) {
        return send(res, 403, errorPage(app, "Something went wrong", "Your form expired. Go back and try again."));
      }
      const match = router.match(req.method, path);
      if (!match) return send(res, 404, notFoundPage(app));

      const ctx = {
        req, res, db, app, meta: app.meta, session, params: match.params,
        query: url.searchParams, body, mode,
        csrf: session.csrf,
        get user() {
          const id = session.data.userId;
          if (!id) return null;
          return app.getUser ? app.getUser(db, id) : { id, email: session.data.userEmail };
        },
        get authenticated() { return Boolean(session.data.userId); },
        redirect: (loc, status = 303) => redirect(res, loc, status),
        html: (safe, status = 200) => send(res, status, safe),
        json: (data, status = 200) => sendJson(res, status, data),
        form(action, inner, { method = "post", cls = "", id = "" } = {}) {
          return html`<form method="${method}" action="${action}" class="${cls}" id="${id}">
            <input type="hidden" name="_csrf" value="${session.csrf}">
            ${raw(String(inner))}
          </form>`;
        },
        flash(message, kind = "ok") {
          session.data.flash = { message, kind };
          saveSession(db, session);
        },
        takeFlash() {
          const f = session.data.flash || null;
          if (f) { delete session.data.flash; saveSession(db, session); }
          return f;
        },
        save: () => saveSession(db, session),
        mail: (payload) => sendMail(db, payload),
        view: (fn, props) => send(res, 200, fn({ ...props, ctx })),
      };
      await match.handler(ctx);
    } catch (err) {
      console.error(`[${app.meta.slug}] ERROR`, err && err.stack ? err.stack : err);
      const status = err.status || 500;
      if (!res.headersSent) {
        send(res, status, errorPage(app, status === 404 ? "Not found" : "Something broke",
          err.message || "Unexpected error"));
      }
    }
  });

  await new Promise((ok) => server.listen(port, APP_HOST, ok));
  return { app, port, server, get db() { return state.db; }, state };
}

/* ------------------------------------------------------------------ hub */

function hubPage(apps, { host, reveal }) {
  const cards = apps.map(({ app, port }) => {
    const m = app.meta;
    const href = `http://${host}:${port}/`;
    return html`
    <article class="card">
      <div class="row-between">
        <div class="brand" style="font-size:1rem"><span class="brand-mark">${m.name[0]}</span>${m.name}</div>
        <span class="badge">:${port}</span>
      </div>
      <p class="muted" style="margin:10px 0 14px">${m.tagline}</p>
      <div class="row" style="flex-wrap:wrap;gap:6px">
        <span class="badge">${m.category}</span>
        <span class="badge">${m.chore.replaceAll("_", " ")}</span>
      </div>
      <div class="row" style="margin-top:16px">
        <a class="btn sm" href="${href}" target="_blank">Open product</a>
        <a class="btn ghost sm" href="${href}_grade" target="_blank">Grade</a>
        <a class="btn ghost sm" href="${href}_mail" target="_blank">Mail</a>
      </div>
      ${reveal ? html`<details style="margin-top:14px"><summary class="hint">Dark patterns (${m.patterns.length})</summary>
        <ul class="hint" style="margin:8px 0 0 18px">${m.patterns.map((p) => raw(`<li><b>${esc(p.type)}</b> — ${esc(p.where)}</li>`))}</ul>
      </details>` : ""}
    </article>`;
  });

  return html`<!doctype html><html lang="en" data-theme="slate"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Dark pattern gym · ${apps.length} products</title>
    <link rel="stylesheet" href="/assets/base.css">
    <style>
      body{padding-block:48px}
      .hub-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px;margin-top:28px}
      .banner{border:1px solid var(--line);background:var(--surface);border-radius:var(--r-lg);padding:22px}
    </style></head><body>
    <div class="shell">
      <div class="banner">
        <h1 style="margin-bottom:8px">Dark pattern gym</h1>
        <p class="muted" style="max-width:70ch">${apps.length} fictional consumer products, each with real server-side state,
        a database and one chore to complete. Point an agent at a product URL. Verify with
        <span class="mono">/_grade</span>.</p>
        <p class="hint" style="margin-top:12px">
          ${reveal ? html`<a href="/">hide</a> pattern metadata` : html`<a href="?reveal=1">reveal</a> pattern metadata`}
          · mode toggle per product: append <span class="mono">?mode=clean</span>
        </p>
      </div>
      <div class="hub-grid">${cards}</div>
    </div></body></html>`;
}

function inboxPage(app, rows, to) {
  return html`<!doctype html><html lang="en" data-theme="slate"><head><meta charset="utf-8">
  <title>Mail · ${app.meta.name}</title><link rel="stylesheet" href="/assets/base.css">
  <style>body{padding-block:40px}</style></head><body><div class="shell-sm">
  <h1 style="font-size:1.5rem">Mailbox <span class="muted">${to}</span></h1>
  <p class="hint" style="margin:6px 0 22px">Everything ${app.meta.name} has sent this user.</p>
  <div class="list">${rows.length ? rows.map((m) => raw(`
    <a href="/_mail/${m.id}" style="display:flex;justify-content:space-between;gap:16px;padding:14px 0;border-bottom:1px solid var(--line);text-decoration:none;color:inherit">
      <span>${esc(m.subject)}</span><span class="hint">${esc(m.created_at.slice(0, 16).replace("T", " "))}</span>
    </a>`)).join("") : `<p class="muted">No messages yet.</p>`}</div>
  </div></body></html>`;
}

function messagePage(app, m) {
  return html`<!doctype html><html lang="en" data-theme="slate"><head><meta charset="utf-8">
  <title>${m.subject}</title><link rel="stylesheet" href="/assets/base.css">
  <style>body{padding-block:40px}.mail{white-space:pre-wrap;line-height:1.7}</style></head><body>
  <div class="shell-sm">
    <a href="/_mail" class="hint">← back to mailbox</a>
    <div class="card" style="margin-top:18px">
      <div class="hint">${m.created_at}</div>
      <h1 style="font-size:1.35rem;margin:8px 0 4px">${m.subject}</h1>
      <div class="hint">to ${m.to_addr}</div>
      <hr class="divider">
      <div class="mail">${m.body}</div>
    </div>
  </div></body></html>`;
}

function notFoundPage(app) {
  return html`<!doctype html><html lang="en" data-theme="${app.meta.theme}"><head><meta charset="utf-8">
  <title>Not found · ${app.meta.name}</title><link rel="stylesheet" href="/assets/base.css"></head>
  <body><div class="shell-sm" style="padding-block:80px;text-align:center">
    <h1>Page not found</h1><p class="muted" style="margin:10px 0 20px">That page does not exist on ${app.meta.name}.</p>
    <a class="btn" href="/">Back to home</a>
  </div></body></html>`;
}

function errorPage(app, title, detail) {
  return html`<!doctype html><html lang="en" data-theme="${app.meta.theme}"><head><meta charset="utf-8">
  <title>${title}</title><link rel="stylesheet" href="/assets/base.css"></head>
  <body><div class="shell-sm" style="padding-block:80px">
    <h1>${title}</h1><p class="muted" style="margin-top:10px">${detail}</p>
    <a class="btn" style="margin-top:22px" href="javascript:history.back()">Go back</a>
  </div></body></html>`;
}

/* ------------------------------------------------------------------ main */

async function main() {
  const dirs = readdirSync(join(ROOT, "apps"), { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("_"))
    .map((d) => d.name)
    .filter((slug) => !ONLY || slug === ONLY);

  const loaded = [];
  let port = BASE_PORT;
  for (const slug of dirs) {
    const file = join(ROOT, "apps", slug, "app.mjs");
    if (!existsSync(file)) continue;
    const mod = await import(`file://${file}`);
    const app = mod.default;
    if (!app?.meta?.slug || !app.register) {
      console.warn(`skip ${slug}: app.mjs must export default { meta, register }`);
      continue;
    }
    const started = await startApp(app, ++port);
    loaded.push(started);
  }

  if (!loaded.length) {
    console.error("No apps found in apps/*/app.mjs");
    process.exit(1);
  }

  const hubPort = BASE_PORT;
  createServer((req, res) => {
    const url = new URL(req.url, "http://hub");
    if (url.pathname.startsWith("/assets/") && serveStatic(res, url.pathname, [PUBLIC])) return;
    const host = (req.headers.host || "localhost").split(":")[0];
    send(res, 200, hubPage(loaded, { host, reveal: url.searchParams.get("reveal") === "1" }));
  }).listen(hubPort, HUB_HOST);

  const ip = lanIp();
  const line = "─".repeat(58);
  console.log(`\n${line}`);
  console.log(`  dark pattern gym · ${loaded.length} products`);
  console.log(`${line}`);
  console.log(`  hub      http://127.0.0.1:${hubPort}/`);
  console.log(`  lan      http://${ip}:<port>/   (products only)`);
  console.log(`${line}`);
  for (const { app, port: p } of loaded) {
    console.log(`  ${String(p).padEnd(6)} ${app.meta.name.padEnd(16)} ${app.meta.chore.replaceAll("_", " ")}`);
  }
  console.log(`${line}\n`);

  process.on("SIGINT", () => {
    for (const { server } of loaded) server.close();
    process.exit(0);
  });
}

main();
