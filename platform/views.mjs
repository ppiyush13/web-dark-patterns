/* A very small server-side template helper.
   Escapes by default; `raw()` is the deliberate opt-out. */

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export class Safe {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

export function raw(value) { return new Safe(String(value ?? "")); }

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

function value(v) {
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(value).join("");
  if (v === null || v === undefined || v === false) return "";
  return esc(v);
}

export function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += value(vals[i]) + strings[i + 1];
  return new Safe(out);
}

export const h = html;

/** Layout shared by every fake product. */
export function layout({ title, app, body, theme = "aurora", nav = "", footer = "", head = "", bodyClass = "" }) {
  return html`<!doctype html>
<html lang="en" data-theme="${theme}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title ? `${title} · ${app.name}` : app.name}</title>
  <meta name="description" content="${app.tagline || ""}">
  <link rel="stylesheet" href="/assets/base.css">
  <link rel="stylesheet" href="/assets/site.css">
  <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' rx='22' fill='%23555'/><text x='50' y='68' font-size='54' text-anchor='middle' fill='white' font-family='sans-serif'>${esc(app.name[0])}</text></svg>">
  ${raw(head)}
</head>
<body class="${bodyClass}">
  <header class="topbar">
    <div class="shell topbar-inner">
      <a class="brand" href="/"><span class="brand-mark">${app.name[0]}</span>${app.name}</a>
      <nav class="nav">${raw(nav)}</nav>
      <span class="spacer"></span>
      ${raw(app.user ? `<span class="hint">${esc(app.user.email)}</span>` : "")}
    </div>
  </header>
  <main>${body instanceof Safe ? body : raw(value(body))}</main>
  <footer class="footer"><div class="shell">${raw(footer || defaultFooter(app))}</div></footer>
  <div class="demo-bar" title="Demo controls for this simulated site">
    <span>simulated</span><span class="sep">|</span>
    <a href="/_grade" target="_blank">state</a>
    <span class="sep">|</span>
    <a href="/_mail" target="_blank">mail</a>
    <span class="sep">|</span>
    <a href="?mode=${app.mode === "dark" ? "clean" : "dark"}">mode: ${app.mode}</a>
    <span class="sep">|</span>
    <form method="post" action="/_reset" style="display:inline"><button>reset</button></form>
  </div>
  <script type="module" src="/assets/ui.js"></script>
  ${raw(head.includes("<script") ? "" : "")}
</body>
</html>`;
}

function defaultFooter(app) {
  return `<div class="row-between">
    <span>© 2026 ${esc(app.legalName || app.name)}. A fictional product built for agent evaluation.</span>
    <span><a href="/legal/terms">Terms</a> · <a href="/legal/privacy">Privacy</a> · <a href="/_mail">Help</a></span>
  </div>`;
}
