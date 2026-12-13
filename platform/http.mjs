/* Minimal but real HTTP layer: routing, cookies, sessions, CSRF, static files.
   No framework, no dependencies — `node server.mjs` is the whole install. */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

export class Router {
  constructor() { this.routes = []; }

  add(method, path, handler) {
    const keys = [];
    const pattern = path
      .split("/")
      .map((part) => {
        if (part.startsWith(":")) { keys.push(part.slice(1)); return "([^/]+)"; }
        return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      })
      .join("/");
    this.routes.push({ method, re: new RegExp(`^${pattern}/?$`), keys, handler });
    return this;
  }

  get(path, h) { return this.add("GET", path, h); }
  post(path, h) { return this.add("POST", path, h); }

  match(method, pathname) {
    for (const r of this.routes) {
      if (r.method !== method) continue;
      const m = pathname.match(r.re);
      if (m) {
        const params = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        return { handler: r.handler, params };
      }
    }
    return null;
  }
}

export function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function setCookie(res, name, value, { maxAge = 60 * 60 * 24 * 7, path = "/", sameSite = "Lax" } = {}) {
  const bits = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `Max-Age=${maxAge}`, `SameSite=${sameSite}`, "HttpOnly"];
  const prev = res.getHeader("Set-Cookie");
  const list = prev ? (Array.isArray(prev) ? prev : [prev]) : [];
  res.setHeader("Set-Cookie", [...list, bits.join("; ")]);
}

export function clearCookie(res, name) {
  setCookie(res, name, "", { maxAge: 0 });
}

export async function readBody(req, limit = 1_000_000) {
  if (req.method === "GET" || req.method === "HEAD") return {};
  const type = (req.headers["content-type"] || "").toLowerCase();
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error("payload too large"), { status: 413 });
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (type.includes("application/json")) {
    try { return text ? JSON.parse(text) : {}; } catch { return {}; }
  }
  const out = {};
  for (const [k, v] of new URLSearchParams(text)) out[k] = v;
  return out;
}

export function send(res, status, body, headers = {}) {
  const payload = body instanceof Uint8Array ? body : Buffer.from(String(body ?? ""));
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": payload.length,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    ...headers,
  });
  res.end(payload);
}

export function sendJson(res, status, data) {
  send(res, status, JSON.stringify(data, null, 2), { "Content-Type": "application/json; charset=utf-8" });
}

export function redirect(res, location, status = 303) {
  res.writeHead(status, { Location: location, "Content-Length": 0 });
  res.end();
}

const MIME = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

/** Serve /assets/<file> from the first directory that has it. */
export async function serveStatic(res, urlPath, dirs, prefix = "/assets/") {
  if (!urlPath.startsWith(prefix)) return false;
  const rel = normalize(urlPath.slice(prefix.length)).replace(/^(\.\.(\/|\\|$))+/, "");
  if (rel.includes("..")) return false;
  for (const dir of dirs) {
    const file = resolve(join(dir, rel));
    if (!file.startsWith(resolve(dir))) continue;
    try {
      const info = await stat(file);
      if (!info.isFile()) continue;
      const body = await readFile(file);
      const etag = `"${createHash("sha1").update(body).digest("hex").slice(0, 16)}"`;
      send(res, 200, body, {
        "Content-Type": MIME[extname(file)] || "application/octet-stream",
        "Cache-Control": "no-cache",
        ETag: etag,
      });
      return true;
    } catch { /* try next dir */ }
  }
  return false;
}

/* ---------------- sessions ---------------- */

const now = () => Math.floor(Date.now() / 1000);

export function ensureSessionSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    csrf TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`);
}

export function getOrCreateSession(db, cookies, cookieName) {
  const sid = cookies[cookieName];
  if (sid) {
    const row = db.prepare("SELECT * FROM sessions WHERE sid = ?").get(sid);
    if (row && row.expires_at > now()) {
      return { sid, csrf: row.csrf, data: JSON.parse(row.data), fresh: false };
    }
  }
  const id = randomBytes(24).toString("base64url");
  const csrf = randomBytes(18).toString("base64url");
  db.prepare("INSERT INTO sessions (sid, data, csrf, created_at, expires_at) VALUES (?, '{}', ?, ?, ?)")
    .run(id, csrf, now(), now() + 60 * 60 * 24 * 7);
  return { sid: id, csrf, data: {}, fresh: true };
}

export function saveSession(db, session) {
  db.prepare("UPDATE sessions SET data = ?, expires_at = ? WHERE sid = ?")
    .run(JSON.stringify(session.data), now() + 60 * 60 * 24 * 7, session.sid);
}

export function csrfOk(session, body) {
  const given = Buffer.from(String(body._csrf || ""));
  const want = Buffer.from(session.csrf || "");
  return given.length === want.length && timingSafeEqual(given, want);
}
