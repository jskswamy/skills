import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { parseFrontmatter } from "../../scripts/lib/skills.mjs";

async function collectFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(full)));
    } else {
      files.push(full);
    }
  }
  return files;
}

test("cadence files contain no hardcoded user home paths or personal emails", async () => {
  const files = [
    ...(await collectFiles("skills/cadence")),
    ...(await collectFiles("templates/cadence")),
    ...(await collectFiles("evals/cadence")),
    "docs/specs/2026-12-07-cadence-design.md",
  ];

  const forbidden = [
    { name: "macOS user home path", re: /\/Users\/[A-Za-z0-9._-]+/ },
    { name: "Linux user home path", re: /\/home\/[A-Za-z0-9._-]+/ },
    { name: "personal email address", re: /[A-Za-z0-9._%+-]+@(?:gmail|icloud|yahoo|outlook|hotmail)\.[a-z]+/i },
  ];

  for (const file of files) {
    const content = await readFile(file, "utf8");
    for (const rule of forbidden) {
      assert.doesNotMatch(content, rule.re, `${file} must not contain a ${rule.name}`);
    }
  }
});

test("cadence skills enforce XDG config, confirmation gate, shell safety, and size limits", async () => {
  const setup = await readFile("skills/cadence/setup/SKILL.md", "utf8");
  const plan = await readFile("skills/cadence/plan/SKILL.md", "utf8");
  const review = await readFile("skills/cadence/review/SKILL.md", "utf8");
  const horizons = await readFile("templates/cadence/horizons.md", "utf8");
  const gate = await readFile("templates/cadence/confirmation-gate.md", "utf8");

  for (const [name, content] of [
    ["setup", setup],
    ["plan", plan],
    ["review", review],
  ]) {
    assert.ok(Buffer.byteLength(content, "utf8") <= 8000, `cadence:${name} SKILL.md must be <= 8000 bytes`);
  }

  const setupFm = parseFrontmatter(setup);
  assert.equal(String(setupFm["disable-model-invocation"]), "true", "cadence:setup must be hidden from model auto-invocation");
  assert.match(setup, /XDG_CONFIG_HOME.*\.config\}?\/cadence\/config\.yaml/);

  for (const [name, content] of [
    ["plan", plan],
    ["review", review],
  ]) {
    assert.match(content, /\/cadence:setup/, `cadence:${name} must redirect missing config to /cadence:setup`);
    assert.match(content, /Unrouted — pick context/, `cadence:${name} must not silently route unmatched items`);
    assert.match(content, /explicit user confirmation/i, `cadence:${name} must enforce confirmation gate`);
    assert.match(content, /<<'EOF'|'EOF'/, `cadence:${name} must require single-quoted heredoc stdin writes`);
    assert.match(content, /last_runs\.(plan|review)\.<horizon>\.<context_id>/, `cadence:${name} must key state cursors per context`);
  }

  assert.match(review, /Capacities first/i, "cadence:review must commit Capacities before completing Things 3 Inbox items");
  assert.match(review, /leave the Things 3 Inbox item untouched/i, "cadence:review must preserve Things 3 Inbox item on Capacities failure");
  assert.match(horizons, /search "<period-key>"/, "horizons template must require search-before-create upsert");
  assert.match(gate, /Zero writes to Capacities, Things 3, or Google Calendar/i, "confirmation gate must forbid unapproved writes");
});
