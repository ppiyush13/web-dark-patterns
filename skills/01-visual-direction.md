# Skill 01 — Visual direction

Distilled from `financial-ui-styles` (rgourley), `better-colors`/`oklch` and
`better-typography` (jakubkrehel). Use this once per site, before writing markup.
The goal is a product that looks shipped, not a bootstrap demo.

## The non-negotiables

1. **One accent colour, used sparingly.** Brand colour appears on primary actions,
   links, and one small flourish. If more than ~8% of the page is accent, stop.
2. **Neutrals carry the page.** Backgrounds, borders and text do the work.
   Use a 6-step neutral ramp: bg → surface → surface-2 → line → line-strong → ink.
3. **Type scale, not type sizes.** Pick from the tokens in `platform/public/base.css`
   (`--step--1 … --step-4`). Never invent a 27px headline.
4. **Space is a system.** Use `--sp-1 … --sp-8`. Related things 8–12px apart,
   unrelated things 32–48px apart. Consistency reads as quality.
5. **One radius family.** Cards 14–20px, inputs/buttons 10px, pills 999px.
   Mixing 6/12/18/24 on one page looks amateur.
6. **Depth is almost invisible.** One soft shadow on raised cards. No glows,
   no coloured drop shadows, no glassmorphism.

## Pick a theme, then bend it

`base.css` ships six themes via `data-theme`: `aurora`, `citrus`, `slate`,
`plum`, `ocean`, `sand`. Choose one that fits the category:

| Category | Theme | Why |
|---|---|---|
| gym, food, home goods | `sand`, `citrus` | warm, human, consumer |
| bank, insurance, utility | `ocean`, `aurora` | calm, trustworthy |
| devtools, cloud, SaaS | `slate`, `aurora` | technical, dense |
| beauty, wellness, media | `plum` | softer, editorial |

Then write **only** `apps/<slug>/public/site.css` with:
- one signature detail (a gradient, a rule line, a numbered step marker)
- layout for anything base.css doesn't have
- never redefine the token system

## Type

- Sans stack only, from `--font-sans`. Mono is for codes, amounts in tables, IDs.
- Headlines: `letter-spacing: -0.02em`, weight 650. Body: 400–450, `line-height: 1.55`.
- **Tabular numbers** for any money (`font-variant-numeric: tabular-nums`) — see `.price`.
- No all-caps body text. Small caps labels are fine at `--step--1` with `letter-spacing: .08em`.
- Real copy. Never `Lorem ipsum`. A fake product still has opinions, hours, policies.

## Layout

- One column, max `680px`, for any decision flow (pay, cancel, confirm).
  Two columns only for comparison (plans, charges, line items).
- Content max width `1120px` for marketing/home surfaces.
- The primary action is **visible without scrolling** on a 1280×800 window.
- Sticky header is fine; sticky footer bars are a dark pattern — only use one when a
  task brief explicitly asks for it.
- Mobile: single column, 16px side padding. The base CSS already does this.

## What "polished" looks like here

- An empty state exists and is written in the product's voice.
- Every destructive action has a consequence sentence next to it.
- Amounts are formatted (`$89.00`, not `8900`), dates are human (`Dec 31, 2026`).
- Buttons say what happens ("Cancel membership", not "Submit").
- The logo is a single letter in a rounded square — do not draw an SVG mascot.

## Anti-patterns (visual)

These make a site read as generated. None of them are allowed:

- purple gradient hero + three identical feature cards
- emoji used as icons (🔥 ✅ 🚀)
- the words "Welcome to", "Your one-stop", "Seamlessly"
- centered body paragraphs of 3+ lines
- 20px radius on inputs
- a dark pattern *plus* broken layout — the trap must sit inside a good page
- lorem ipsum, TODO, placeholder@example.com, "Company Name"

## Done when

A stranger can tell you what the product sells, what it costs, and what the main
action is, from the first screen, without reading the brief.
