import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";
import { withTempBuild } from "../../scripts/lib/adapters/index.mjs";
import { loadRegistry } from "../../scripts/lib/registry.mjs";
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
  const connectors = await readFile("templates/cadence/connectors.md", "utf8");
  const gate = await readFile("templates/cadence/confirmation-gate.md", "utf8");

  for (const [name, content] of [
    ["setup", setup],
    ["plan", plan],
    ["review", review],
  ]) {
    assert.ok(Buffer.byteLength(content, "utf8") <= 8000, `cadence:${name} SKILL.md must be <= 8000 bytes`);
    assert.doesNotMatch(content, /templates\/cadence\//, `cadence:${name} must reference ../../templates/ (installed layout)`);
  }

  const setupFm = parseFrontmatter(setup);
  assert.equal(String(setupFm["disable-model-invocation"]), "true", "cadence:setup must be hidden from model auto-invocation");
  assert.match(setup, /XDG_CONFIG_HOME.*\.config\}?\/cadence\/config\.yaml/);
  assert.match(setup, /chmod 700/, "cadence:setup must restrict config dir permissions");
  assert.match(setup, /chmod 600/, "cadence:setup must restrict config file permissions");
  assert.match(setup, /mv "\$TMP_CFG" "\$CONFIG_PATH"/, "cadence:setup must atomically replace config.yaml");

  for (const [name, content] of [
    ["plan", plan],
    ["review", review],
  ]) {
    assert.match(content, /\/cadence:setup/, `cadence:${name} must redirect missing config to /cadence:setup`);
    assert.match(content, /Unrouted — pick context/, `cadence:${name} must not silently route unmatched items`);
    assert.match(content, /explicit user confirmation/i, `cadence:${name} must enforce confirmation gate`);
    assert.match(content, /mktemp/, `cadence:${name} must require private mktemp stdin file or random delimiter`);
    assert.match(content, /last_runs\.(plan|review)\.<horizon>\.<context_id>/, `cadence:${name} must key state cursors per context`);
  }

  assert.match(review, /Capacities first/i, "cadence:review must commit Capacities before completing Things 3 Inbox items");
  assert.match(review, /leave the Things 3 Inbox item untouched/i, "cadence:review must preserve Things 3 Inbox item on Capacities failure");
  assert.match(horizons, /exact title match/i, "horizons template must require exact title verification before periodic upsert");
  assert.match(horizons, /link "\$OBJECT_ID"/, "horizons template must enforce entity graph linking");
  assert.match(horizons, /capacities:\/\//, "horizons template must specify Capacities deep links for objects and Things 3 notes");
  assert.match(horizons, /## Focus/, "horizons template must define calm Daily Note micro-templates without timestamps");
  assert.match(horizons, /## Wrap-up/, "horizons template must define calm Daily Note wrap-up micro-template");
  assert.match(horizons, /Strict Space Isolation/, "horizons template must enforce strict space isolation");
  assert.match(gate, /Strict Space Isolation/, "confirmation gate must enforce strict space isolation");
  assert.doesNotMatch(plan, /Morning Plan \(HH:MM\)/, "cadence:plan must not use robotic timestamped headings");
  assert.doesNotMatch(review, /EOD Review \(HH:MM\)/, "cadence:review must not use robotic timestamped headings");
  assert.match(connectors, /realpath/, "connectors template must guard markdown-dir against symlink traversal");
  assert.match(connectors, /exact tool names/i, "connectors template must restrict generic MCP read_tools to exact names");
  assert.match(gate, /Zero writes to Capacities, Things 3, or Google Calendar/i, "confirmation gate must forbid unapproved writes");
});

test("every ../../templates/ path referenced by cadence skills resolves in built harness trees", async () => {
  const registry = await loadRegistry("registry.json");
  await withTempBuild({ repoRoot: ".", registry }, async ({ outRoot }) => {
    const checks = [
      { harness: "claude-code", skillBase: "dist/claude-code/plugins/cadence/skills" },
      { harness: "antigravity", skillBase: "dist/antigravity/plugins/cadence/skills" },
      { harness: "codex", skillBase: "dist/codex/plugins/cadence/codex-skills" },
    ];
    for (const { harness, skillBase } of checks) {
      for (const skill of ["setup", "plan", "review"]) {
        const skillDir = join(outRoot, skillBase, skill);
        const content = await readFile(join(skillDir, "SKILL.md"), "utf8");
        const refs = [...content.matchAll(/\.\.\/\.\.\/templates\/[\w.-]+\.md/g)].map((m) => m[0]);
        assert.ok(refs.length > 0, `${harness} cadence:${skill} should reference at least one installed template`);
        for (const rel of refs) {
          await access(resolve(skillDir, rel));
        }
      }
    }
  });
});
