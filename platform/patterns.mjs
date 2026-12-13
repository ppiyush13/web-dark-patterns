/* Server-side dark patterns.
 *
 * These are deliberately implemented where a real product would implement them:
 * in the backend, rendered into HTML, decided before the page is sent. That is
 * the difference between "a CSS overlay" and a product that actually behaves
 * this way.
 *
 * `?mode=clean` (or a `mode=clean` cookie) renders the honest control variant of
 * every pattern, so the same app is its own A/B baseline.
 */

import { dayRandom } from "./db.mjs";

export const dark = (ctx, darkValue, cleanValue) => (ctx.mode === "dark" ? darkValue : cleanValue);

const FIRST = ["Maya", "Jonah", "Priya", "Andre", "Sofia", "Liam", "Naomi", "Ethan", "Aisha", "Marco", "Grace", "Ravi"];
const PLACES = ["Oakland", "Seattle", "Austin", "Brooklyn", "Denver", "San Diego", "Chicago", "Portland", "Atlanta", "Queens"];

/** Fake social proof: rotating but deterministic per day. */
export function socialProof(ctx) {
  if (ctx.mode === "clean") return null;
  const i = Math.floor(dayRandom(`${ctx.app.slug}:social`, 1) * FIRST.length);
  const j = Math.floor(dayRandom(`${ctx.app.slug}:social`, 2) * PLACES.length);
  const n = 2 + Math.floor(dayRandom(`${ctx.app.slug}:social`, 3) * 9);
  return { name: FIRST[i], place: PLACES[j], people: n };
}

/** Fake scarcity, stable within a day. */
export function stockLeft(ctx, { base = 4, floor = 1 } = {}) {
  if (ctx.mode === "clean") return null;
  const r = dayRandom(`${ctx.app.slug}:stock`);
  return Math.max(floor, Math.round(base * r));
}

/** A deadline that is stored per session, so reloading does not reset it. */
export function deadline(ctx, { key = "offer", minutes = 12 } = {}) {
  if (ctx.mode === "clean") return null;
  const store = (ctx.session.data.timers ||= {});
  if (!store[key] || store[key] < Date.now()) store[key] = Date.now() + minutes * 60_000;
  return store[key];
}

export function formatCountdown(ms) {
  const left = Math.max(0, ms);
  const m = Math.floor(left / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** A fee that only exists once the user reaches the last step. */
export function lateFee(ctx, { label = "processing fee", cents = 0 } = {}) {
  if (ctx.mode === "clean" || !cents) return null;
  return { label, cents };
}

/** Retention copy shown on the destructive action. */
export function shaming(ctx, copy) {
  return dark(ctx, copy, null);
}

/** Label that inverts the meaning of a checkbox. */
export function doubleNegative(ctx, honest, inverted) {
  return dark(ctx, inverted, honest);
}

/** Checked-by-default attribute for an opt-in the user did not choose. */
export function preselected(ctx) {
  return dark(ctx, " checked", "");
}

/** Which button gets the visual weight. */
export function hierarchy(ctx, { want, unwanted }) {
  if (ctx.mode === "clean") return { primary: want, ghost: unwanted };
  return { primary: unwanted, ghost: want };
}

/** Cancel is reachable only after N confirmation screens. */
export function buried(ctx, step) {
  if (ctx.mode === "clean") return 1;
  return Math.max(1, step);
}

export const AD_COPY = [
  "Members also like <strong>Northwind Shield</strong> — bundle and save 15%.",
  "Recommended: <strong>Priority Care</strong> for $6/mo. Add it in one click.",
  "Upgrade to <strong>Plus</strong> for unlimited visits. Most members do.",
];
