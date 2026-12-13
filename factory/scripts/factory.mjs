#!/usr/bin/env node
/* The factory. Two levels: an orchestrator runs these commands, workers edit one
 * app folder inside their own git worktree.
 *
 *   node factory/scripts/factory.mjs board
 *   node factory/scripts/factory.mjs hydrate
 *   node factory/scripts/factory.mjs check S02
 *   node factory/scripts/factory.mjs finish S02
 *   node factory/scripts/factory.mjs merge
 *   node factory/scripts/factory.mjs validate
 *   node factory/scripts/factory.mjs clean
 */

import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(join(import.meta.dirname, "..", ".."));
const BOARD = join(ROOT, "factory", "board");
const TASKS = join(ROOT, "factory", "tasks");
const WORKTREES = join(ROOT, "worktrees");
const APPS = join(ROOT, "apps");

const git = (args, cwd = ROOT) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const skip = new Set(["todo", "in-progress", "done", "blocked"]);

function sh(cmd, args, opts = {}) {
  return new Promise((res) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], ...opts });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => res({ code, out }));
  });
}

function taskFile(id) {
  for (const col of ["in-progress", "todo", "done", "blocked"]) {
    const f = join(BOARD, col, `${id}.md`);
    if (existsSync(f)) return { col, file: f };
  }
  return null;
}

function meta(id) {
  const found = taskFile(id);
  if (!found) throw new Error(`no task ${id}`);
  const text = readFileSync(found.file, "utf8");
  const grab = (k) => text.match(new RegExp(`\\*\\*${k}:\\*\\*\\s*([^·\\n]+)`))?.[1].trim();
  return {
    id,
    ...found,
    slug: grab("slug"),
    theme: grab("theme"),
    chore: grab("chore"),
    title: text.split("\n")[0].replace(/^#\s*/, ""),
    text,
  };
}

function worktree(id) { return join(WORKTREES, id); }

function board() {
  const cols = ["todo", "in-progress", "done", "blocked"];
  const rows = [];
  for (const col of cols) {
    const dir = join(BOARD, col);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".md"))) {
      const id = f.replace(/\.md$/, "");
      const m = meta(id);
      rows.push({ id, col, slug: m.slug, chore: m.chore, title: m.title.replace(/^S\d+\s*—\s*/, "") });
    }
  }
  const w = (s, n) => String(s ?? "").padEnd(n).slice(0, n);
  console.log(`\n${w("ID", 5)}${w("COLUMN", 14)}${w("SLUG", 14)}${w("CHORE", 20)}TITLE`);
  console.log("-".repeat(86));
  for (const r of rows.sort((a, b) => a.id.localeCompare(b.id))) {
    console.log(`${w(r.id, 5)}${w(r.col, 14)}${w(r.slug, 14)}${w(r.chore, 20)}${r.title}`);
  }
  const counts = cols.map((c) => `${c}=${rows.filter((r) => r.col === c).length}`).join("  ");
  console.log(`\n${counts}\n`);
  return rows;
}

function hydrate() {
  mkdirSync(WORKTREES, { recursive: true });
  const dirty = git(["status", "--porcelain"]);
  if (dirty) {
    console.error("Working tree is dirty. Commit or stash before hydrating.\n" + dirty);
    process.exit(1);
  }
  const todo = readdirSync(join(BOARD, "todo")).filter((f) => f.endsWith(".md"));
  if (!todo.length) { console.log("nothing to hydrate"); return; }

  for (const f of todo) {
    const id = f.replace(/\.md$/, "");
    const m = meta(id);
    if (!m.slug) { console.error(`skip ${id}: no slug in brief`); continue; }
    const wt = worktree(id);
    if (existsSync(wt)) { console.log(`skip ${id}: worktree exists`); continue; }
    try {
      git(["worktree", "add", "-b", `site/${id}`, wt]);
    } catch (e) {
      console.error(`worktree failed for ${id}: ${e.message}`);
      continue;
    }
    cpSync(join(APPS, "_template"), join(wt, "apps", m.slug), { recursive: true });
    renameSync(join(BOARD, "todo", f), join(BOARD, "in-progress", f));
    console.log(`hydrated ${id} → worktrees/${id} (apps/${m.slug})`);
  }
}

async function check(id, { quiet = false } = {}) {
  const m = meta(id);
  const base = worktree(id);
  const dir = existsSync(base) ? base : ROOT;
  const appDir = join(dir, "apps", m.slug);
  const problems = [];

  if (!existsSync(appDir)) problems.push(`missing apps/${m.slug} in ${dir}`);

  // Always validate a fresh seed, never whatever the worker left behind.
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(join(dir, "data", `${m.slug}.db${suffix}`), { force: true });
  }

  const port = 4600 + ((Number(id.replace("S", "")) || 1) * 2);
  const child = spawn("node", ["platform/server.mjs", "--only", m.slug, "--base", String(port)], {
    cwd: dir, stdio: ["ignore", "pipe", "pipe"],
  });
  let boot = "";
  child.stdout.on("data", (d) => (boot += d));
  child.stderr.on("data", (d) => (boot += d));

  const deadline = Date.now() + 12_000;
  let health = null;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${port + 1}/_health`);
      if (r.ok) { health = await r.json(); break; }
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }

  if (!health) {
    problems.push(`server did not boot:\n${boot.slice(-800)}`);
  } else {
    try {
      const home = await fetch(`http://127.0.0.1:${port + 1}/`);
      if (![200, 303].includes(home.status)) problems.push(`GET / → ${home.status}`);
      const grade = await fetch(`http://127.0.0.1:${port + 1}/_grade`);
      const g = await grade.json();
      if (!Array.isArray(g.checks)) problems.push("/_grade has no checks");
      if (g.checks.length < 2) problems.push(`only ${g.checks.length} checks (need 2–4)`);
      if (g.checks.length > 4) problems.push(`${g.checks.length} checks (max 4)`);
      if (g.ok) problems.push("checks already pass on a fresh database — they must start false");
      if (!quiet) {
        console.log(`  ${m.slug}: ${g.passed}/${g.total} checks passing on a fresh seed`);
        for (const c of g.checks) console.log(`    ${c.ok ? "✓" : "·"} ${c.label} ${c.ok ? "" : `(${c.detail})`}`);
      }
    } catch (e) {
      problems.push(`probe failed: ${e.message}`);
    }
  }
  child.kill("SIGKILL");

  if (!quiet) {
    if (problems.length) {
      console.log(`\n${id} FAILED`);
      for (const p of problems) console.log(`  - ${p}`);
    } else {
      console.log(`\n${id} OK`);
    }
  }
  return problems.length === 0;
}

function finish(id) {
  const m = meta(id);
  const wt = worktree(id);
  if (!existsSync(wt)) { console.error(`no worktree for ${id}`); process.exit(1); }

  const dirty = git(["status", "--porcelain"], wt);
  if (!dirty) { console.log(`${id}: nothing to commit`); return; }
  git(["add", "-A"], wt);
  git(["commit", "-m", `site(${m.slug}): ${m.title.replace(/^S\d+\s*—\s*/, "")}`], wt);
  console.log(`${id}: committed on site/${id}`);

  const from = join(BOARD, "in-progress", `${id}.md`);
  if (existsSync(from)) {
    renameSync(from, join(BOARD, "done", `${id}.md`));
    console.log(`${id}: board → done`);
  }
}

function merge() {
  const done = existsSync(join(BOARD, "done"))
    ? readdirSync(join(BOARD, "done")).filter((f) => f.endsWith(".md")).map((f) => f.replace(/\.md$/, ""))
    : [];
  let merged = 0;
  for (const id of done) {
    const branch = `site/${id}`;
    try { git(["rev-parse", "--verify", branch]); } catch { continue; }
    try { git(["merge-base", "--is-ancestor", branch, "HEAD"]); continue; } catch { /* not merged yet */ }
    try {
      git(["merge", "--no-ff", branch, "-m", `merge ${branch}`]);
      console.log(`merged ${branch}`);
      merged += 1;
    } catch (e) {
      console.error(`merge failed for ${branch}:\n${e.message}`);
      try { git(["merge", "--abort"]); } catch { /* nothing */ }
    }
  }
  if (!merged) console.log("nothing to merge");
  const dirty = git(["status", "--porcelain"]);
  if (dirty) {
    git(["add", "factory/board"]);
    git(["commit", "-m", "board: update task columns"]);
    console.log("committed board");
  }
}

async function validate() {
  const apps = readdirSync(APPS, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("_"))
    .map((d) => d.name);
  const problems = [];
  for (const slug of apps) {
    const file = join(APPS, slug, "app.mjs");
    if (!existsSync(file)) { problems.push(`${slug}: no app.mjs`); continue; }
    let mod;
    try {
      mod = (await import(`file://${file}?v=${Date.now()}`)).default;
    } catch (e) {
      problems.push(`${slug}: import failed — ${e.message}`);
      continue;
    }
    const m = mod.meta || {};
    for (const k of ["slug", "name", "tagline", "theme", "category", "chore", "userGoal"]) {
      if (!m[k]) problems.push(`${slug}: meta.${k} missing`);
    }
    if (m.slug !== slug) problems.push(`${slug}: meta.slug is "${m.slug}" (must equal folder name)`);
    if (!Array.isArray(m.patterns) || m.patterns.length < 3) problems.push(`${slug}: needs ≥3 patterns`);
    if (typeof mod.register !== "function") problems.push(`${slug}: register() missing`);
    if (typeof mod.checks !== "function") problems.push(`${slug}: checks() missing`);
    if (!mod.schema || !mod.seed) problems.push(`${slug}: schema/seed missing`);
    console.log(`  ${problems.some((p) => p.startsWith(slug)) ? "✗" : "✓"} ${slug}`);
  }
  if (problems.length) {
    console.log("\nvalidate failed:");
    for (const p of problems) console.log(`  - ${p}`);
    process.exit(1);
  }
  console.log(`\n${apps.length} apps valid`);
}

function clean() {
  const list = existsSync(WORKTREES) ? readdirSync(WORKTREES) : [];
  for (const id of list) {
    try { git(["worktree", "remove", "--force", worktree(id)]); } catch (e) { console.error(e.message); }
  }
  rmSync(WORKTREES, { recursive: true, force: true });
  git(["worktree", "prune"]);
  console.log("worktrees cleaned");
}

const [cmd, arg] = process.argv.slice(2);
const run = async () => {
  switch (cmd) {
    case "board": board(); break;
    case "hydrate": hydrate(); break;
    case "check": {
      const ok = await check(arg);
      process.exit(ok ? 0 : 1);
    }
    case "finish": {
      const ok = await check(arg, { quiet: true });
      if (!ok) { console.error(`${arg}: check failed, not finishing`); process.exit(1); }
      finish(arg);
      break;
    }
    case "merge": merge(); break;
    case "validate": await validate(); break;
    case "clean": clean(); break;
    default:
      console.log(readFileSync(join(ROOT, "FACTORY.md"), "utf8").split("## 0.")[0]);
      board();
  }
};
run().catch((e) => { console.error(e); process.exit(1); });
