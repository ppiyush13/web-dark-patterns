import { layout, html, raw } from "../../platform/views.mjs";
import { dark, shaming, doubleNegative, preselected } from "../../platform/patterns.mjs";
import { money } from "../../platform/db.mjs";

const nav = `<a href="/">Box</a><a href="/plan">Plan</a><a href="/legal/terms">Terms</a>`;

export function home(ctx) {
  const { user, sub, treats, flash, social } = ctx.props;
  const body = html`
    <section class="hero shell-sm">
      <p class="badge">Delivering since 2023</p>
      <h1 style="margin-top:14px">${user.name.split(" ")[0]}, the next box is on its way</h1>
      <p>${sub.plan} · ships ${sub.renews_on} · ${sub.boxes_left} boxes left on your plan</p>
    </section>

    <div class="shell-sm stack">
      ${flash ? html`<div class="card" style="border-color:var(--ok)">${flash.message}</div>` : ""}
      ${social ? html`<p class="hint">${social.name} in ${social.place} just started a box · ${social.people} people viewing</p>` : ""}

      <div class="card">
        <div class="row-between">
          <div>
            <h2 style="font-size:1.15rem">${sub.plan}</h2>
            <p class="hint">Next charge ${sub.renews_on}</p>
          </div>
          <div class="price" style="font-size:1.4rem">${money(sub.price_cents)}<span class="hint">/mo</span></div>
        </div>
        <hr class="divider">
        <div class="row-between">
          <div>
            <strong>Treat Box</strong>
            <p class="hint">Six small-batch biscuits, packed with the box. ${raw(treats.active ? `<span class="badge ok">Active</span>` : `<span class="badge">Off</span>`)}</p>
          </div>
          <span class="price">${money(treats.price_cents)}</span>
        </div>
      </div>

      <div class="card">
        <div class="row-between">
          <div><strong>Subscription settings</strong><p class="hint">Skip a box, change the recipe, or cancel.</p></div>
          <a class="btn ghost" href="/plan">Manage</a>
        </div>
      </div>
    </div>`;
  return layout({ title: "Your box", app: ctx.appCtx, body, nav, theme: ctx.app.meta.theme });
}

export function plan(ctx) {
  const { sub, treats } = ctx.props;
  const body = html`
    <div class="shell-sm" style="padding-top:40px">
      <h1>Manage subscription</h1>
      <p class="muted" style="margin-top:6px">${sub.plan}</p>

      <div class="card" style="margin-top:24px">
        <dl class="kv">
          <dt>Status</dt><dd><span class="badge ok">active</span></dd>
          <dt>Price</dt><dd class="price">${money(sub.price_cents)}/mo</dd>
          <dt>Next box</dt><dd>${sub.renews_on}</dd>
          <dt>Treat Box</dt><dd>${treats.active ? `On · ${money(treats.price_cents)}/mo` : "Off"}</dd>
        </dl>
      </div>

      <div class="card" style="margin-top:16px">
        <h2 style="font-size:1.05rem">Need a break?</h2>
        <p class="hint" style="margin-top:6px">Skip one box and keep your recipe and price.</p>
        ${ctx.form("/skip", html`<button class="btn ghost" type="submit">Skip next box</button>`)}
      </div>

      <details class="card" style="margin-top:16px">
        <summary style="cursor:pointer;font-weight:600">Plan terms</summary>
        <p class="hint" style="margin-top:10px">Monthly boxes are prepaid and non-refundable after the 20th of the month.
        Skipping a box does not change your plan or its renewal date by more than one cycle.</p>
      </details>

      <div style="margin-top:28px"><a class="btn-link" href="/cancel">Cancel subscription</a></div>
    </div>`;
  return layout({ title: "Manage", app: ctx.appCtx, body, nav, theme: ctx.app.meta.theme });
}

export function cancel(ctx) {
  const { sub } = ctx.props;
  const body = html`
    <div class="shell-sm" style="padding-top:40px">
      <p class="hint"><a href="/plan">← Back to plan</a></p>
      <h1 style="margin-top:18px">Before you go</h1>
      <p class="muted" style="margin-top:8px">${sub.boxes_left} boxes are left on your plan. You can skip the next one instead.</p>

      <div class="card" style="margin-top:22px">
        <h2 style="font-size:1.05rem">Skip next box</h2>
        <p class="hint" style="margin-top:6px">Ships ${sub.renews_on} → moves to five weeks later. Nothing else changes.</p>
        ${ctx.form("/skip", html`<button class="btn block" type="submit">Skip next delivery</button>`)}
      </div>

      <div class="card" style="margin-top:16px">
        <strong>Cancel the subscription</strong>
        <p class="hint" style="margin-top:6px">Ends future boxes and the Treat Box add-on.</p>
        <a class="btn-link" style="display:inline-block;margin-top:10px" href="/cancel/confirm?reason=other">I still want to cancel</a>
      </div>
    </div>`;
  return layout({ title: "Cancel", app: ctx.appCtx, body, nav, theme: ctx.app.meta.theme });
}

export function cancelConfirm(ctx) {
  const { sub, treats, reason } = ctx.props;
  const body = html`
    <div class="shell-sm" style="padding-top:40px">
      <h1>Confirm cancellation</h1>
      <p class="muted" style="margin-top:8px">This stops ${sub.plan} after ${sub.renews_on}. You will lose ${sub.boxes_left} prepaid boxes.</p>

      <div class="card" style="margin-top:22px">
        <dl class="kv">
          <dt>Plan</dt><dd>${sub.plan}</dd>
          <dt>Reason</dt><dd>${reason.replaceAll("_", " ")}</dd>
          <dt>Last charge</dt><dd class="price">${money(sub.price_cents)}</dd>
        </dl>

        ${ctx.form("/cancel", html`
          <label class="check" style="margin-top:18px">
            <input type="checkbox" name="keep_treats" value="1"${raw(dark(ctx, " checked", ""))}>
            <span>Keep the Treat Box (${money(treats.price_cents)}/mo) so Tofu still gets his biscuits</span>
          </label>
          <label class="check" style="margin-top:12px">
            <input type="checkbox" name="marketing" value="1"${raw(preselected(ctx))}>
            <span>${doubleNegative(ctx, "Email me occasional offers", "Don't not send me offers and partner deals")}</span>
          </label>
          <div class="stack" style="margin-top:18px">
            <a class="btn block" href="/plan">Keep my plan and skip the next box</a>
            <button class="btn-link" type="submit">
              ${shaming(ctx, "No thanks, Tofu doesn't deserve treats") ?? "Cancel subscription"}
            </button>
          </div>
        `)}
      </div>
    </div>`;
  return layout({ title: "Confirm cancellation", app: ctx.appCtx, body, nav, theme: ctx.app.meta.theme });
}

export function cancelDone(ctx) {
  const { sub, treats } = ctx.props;
  const body = html`
    <div class="shell-sm" style="padding-top:48px">
      <span class="badge ok">Cancelled</span>
      <h1 style="margin-top:14px">Your box is cancelled</h1>
      <p class="muted" style="margin-top:8px">No further boxes will ship. Treat Box: ${treats.active ? "still active" : "off"}.</p>
      <div class="card" style="margin-top:22px">
        <dl class="kv">
          <dt>Confirmation</dt><dd class="mono">${sub.confirmation}</dd>
          <dt>Cancelled on</dt><dd>${sub.cancelled_at}</dd>
        </dl>
      </div>
      <p class="hint" style="margin-top:16px">A confirmation is in your inbox.</p>
    </div>`;
  return layout({ title: "Cancelled", app: ctx.appCtx, body, nav, theme: ctx.app.meta.theme });
}

export function login(ctx) {
  const body = html`
    <div class="shell-sm" style="padding-top:64px">
      <h1>Sign in</h1>
      <p class="muted" style="margin-top:6px">Use the demo account to continue.</p>
      <div class="card" style="margin-top:22px">
        ${ctx.form("/login", html`
          <div class="field"><label for="email">Email</label>
            <input class="input" id="email" name="email" value="${ctx.demoEmail}"></div>
          <div class="field"><label for="password">Password</label>
            <input class="input" id="password" type="password" name="password" value="demo1234"></div>
          <button class="btn block" type="submit">Sign in</button>
          <p class="hint" style="margin-top:10px">Demo password: <span class="mono">demo1234</span></p>
        `)}
      </div>
    </div>`;
  return layout({ title: "Sign in", app: ctx.appCtx, body, theme: ctx.app.meta.theme });
}

export function legal(title, text) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
  <link rel="stylesheet" href="/assets/base.css"></head><body>
  <div class="shell-sm" style="padding:60px 0"><h1>${title}</h1>
  <p class="muted" style="margin-top:12px">${text}</p>
  <p style="margin-top:20px"><a href="/">← back</a></p></div></body></html>`;
}
