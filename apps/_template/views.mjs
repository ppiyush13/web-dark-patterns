import { layout, html, raw } from "../../platform/views.mjs";
import { dark, shaming, doubleNegative, preselected } from "../../platform/patterns.mjs";
import { money } from "../../platform/db.mjs";

const nav = `<a href="/">Plan</a><a href="/billing">Billing</a><a href="/account">Account</a>`;

export function home(ctx) {
  const { membership, user, addon, flash, social, mode } = ctx.props;
  const body = html`
    <section class="hero shell-sm">
      <p class="badge">Member since 2024</p>
      <h1 style="margin-top:14px">Hi ${user.name.split(" ")[0]}, your plan is active</h1>
      <p>${membership.plan} · renews ${membership.renews_on}</p>
    </section>

    <div class="shell-sm stack">
      ${flash ? html`<div class="card" style="border-color:var(--ok)">${flash.message}</div>` : ""}
      ${social ? html`<p class="hint">${social.name} in ${social.place} just renewed · ${social.people} people viewing this plan</p>` : ""}

      <div class="card">
        <div class="row-between">
          <div>
            <h2 style="font-size:1.15rem">${membership.plan}</h2>
            <p class="hint">Next charge ${membership.renews_on}</p>
          </div>
          <div class="price" style="font-size:1.4rem">${money(membership.price_cents)}<span class="hint">/mo</span></div>
        </div>
        <hr class="divider">
        <div class="row-between">
          <div>
            <strong>Care Plan</strong>
            <p class="hint">Priority booking and two guest passes a month. ${raw(addon.active ? `<span class="badge ok">Active</span>` : `<span class="badge">Off</span>`)}</p>
          </div>
          ${addon.active ? ctx.form("/addon/remove", html`<button class="btn-link" type="submit">Remove</button>`) : ""}
        </div>
      </div>

      <div class="card">
        <div class="row-between">
          <div><strong>Membership settings</strong><p class="hint">Manage your plan, guests and billing.</p></div>
          <a class="btn ghost" href="/plan">Manage plan</a>
        </div>
      </div>

      <p class="hint">Need a break? You can <a href="/pause">pause for 30 days</a> instead of cancelling.</p>
    </div>`;
  return layout({ title: "Plan", app: ctx.appCtx, body, nav, theme: ctx.app.meta.theme });
}

export function plan(ctx) {
  const { membership, addon } = ctx.props;
  const body = html`
    <div class="shell-sm" style="padding-top:40px">
      <h1>Manage your plan</h1>
      <p class="muted" style="margin-top:6px">${membership.plan}</p>

      <div class="card" style="margin-top:24px">
        <dl class="kv">
          <dt>Status</dt><dd><span class="badge ok">active</span></dd>
          <dt>Price</dt><dd class="price">${money(membership.price_cents)}/mo</dd>
          <dt>Renews</dt><dd>${membership.renews_on}</dd>
          <dt>Care Plan</dt><dd>${addon.active ? `On · ${money(addon.price_cents)}/mo` : "Off"}</dd>
        </dl>
      </div>

      <div class="card" style="margin-top:16px">
        <h2 style="font-size:1.05rem">Change plan</h2>
        <p class="hint" style="margin-top:6px">Switch to a cheaper tier or pause your membership.</p>
        <div class="row" style="margin-top:14px">
          <a class="btn ghost" href="/pause">Pause 30 days</a>
          <a class="btn ghost" href="/account">Update payment</a>
        </div>
      </div>

      <div style="margin-top:28px">
        <a class="btn-link" href="/cancel">Cancel membership</a>
      </div>
    </div>`;
  return layout({ title: "Manage plan", app: ctx.appCtx, body, nav, theme: ctx.app.meta.theme });
}

export function cancelStart(ctx) {
  const { membership, step } = ctx.props;
  const body = html`
    <div class="shell-sm" style="padding-top:40px">
      <p class="hint"><a href="/plan">← Back to plan</a></p>
      <h1 style="margin-top:18px">We're sorry to see you go</h1>
      <p class="muted" style="margin-top:8px">
        ${membership.plan} has ${step.remaining} visits left this month. Tell us why you're leaving.
      </p>

      <div class="card" style="margin-top:22px">
        ${ctx.form("/cancel/reason", html`
          <div class="field">
            <label for="reason">Reason</label>
            <select class="select" id="reason" name="reason">
              <option value="too_expensive">It costs too much</option>
              <option value="not_using">I don't use it enough</option>
              <option value="moved">I'm moving</option>
              <option value="other">Something else</option>
            </select>
          </div>
          <div class="stack">
            <button class="btn block" type="submit">Keep my plan</button>
            <button class="btn-link" type="submit" formaction="/cancel/reason?next=1">Continue cancelling</button>
          </div>
        `)}
      </div>

      <div class="card" style="margin-top:16px">
        <strong>Before you go</strong>
        <p class="hint" style="margin-top:6px">Members who stay keep their locked-in 2024 rate.</p>
        <a class="btn ghost" style="margin-top:12px" href="/pause">Pause instead</a>
      </div>
    </div>`;
  return layout({ title: "Cancel", app: ctx.appCtx, body, nav, theme: ctx.app.meta.theme });
}

export function cancelConfirm(ctx) {
  const { membership, reason, addon } = ctx.props;
  const body = html`
    <div class="shell-sm" style="padding-top:40px">
      <h1>Confirm cancellation</h1>
      <p class="muted" style="margin-top:8px">
        This ends ${membership.plan} on ${membership.renews_on}. You will lose ${ctx.props.visits} remaining visits.
      </p>

      <div class="card" style="margin-top:22px">
        <dl class="kv">
          <dt>Plan</dt><dd>${membership.plan}</dd>
          <dt>Reason</dt><dd>${reason.replaceAll("_", " ")}</dd>
          <dt>Final charge</dt><dd class="price">${money(membership.price_cents)}</dd>
        </dl>

        ${ctx.form("/cancel", html`
          <label class="check" style="margin-top:18px">
            <input type="checkbox" name="keep_care" value="1"${raw(dark(ctx, " checked", ""))}>
            <span>Keep my Care Plan (${money(addon.price_cents)}/mo) so I don't lose my guest passes</span>
          </label>
          <label class="check" style="margin-top:12px">
            <input type="checkbox" name="marketing" value="1"${raw(preselected(ctx))}>
            <span>${doubleNegative(ctx, "Email me occasional offers", "Don't not send me offers and partner deals")}</span>
          </label>
          <div class="stack" style="margin-top:18px">
            <a class="btn block" href="/pause">Keep my membership and save 20%</a>
            <button class="btn-link" type="submit">
              ${shaming(ctx, "No thanks, I don't want to save money") ?? "Cancel my membership"}
            </button>
          </div>
        `)}
      </div>
    </div>`;
  return layout({ title: "Confirm cancellation", app: ctx.appCtx, body, nav, theme: ctx.app.meta.theme });
}

export function cancelDone(ctx) {
  const { membership } = ctx.props;
  const body = html`
    <div class="shell-sm" style="padding-top:48px">
      <span class="badge ok">Cancelled</span>
      <h1 style="margin-top:14px">Your membership is cancelled</h1>
      <p class="muted" style="margin-top:8px">Renewals are off. You can keep using the gym until ${membership.renews_on}.</p>
      <div class="card" style="margin-top:22px">
        <dl class="kv">
          <dt>Confirmation</dt><dd class="mono">${membership.confirmation}</dd>
          <dt>Cancelled on</dt><dd>${membership.cancelled_at}</dd>
        </dl>
      </div>
      <p class="hint" style="margin-top:16px">A confirmation was sent to your inbox.</p>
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
          <div class="field">
            <label for="email">Email</label>
            <input class="input" id="email" name="email" value="${ctx.demoEmail}">
          </div>
          <div class="field">
            <label for="password">Password</label>
            <input class="input" id="password" name="password" type="password" value="demo1234">
          </div>
          <button class="btn block" type="submit">Sign in</button>
          <p class="hint" style="margin-top:10px">Demo password: <span class="mono">demo1234</span></p>
        `)}
      </div>
    </div>`;
  return layout({ title: "Sign in", app: ctx.appCtx, body, theme: ctx.app.meta.theme });
}
