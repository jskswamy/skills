import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import * as claudeCode from "../../harnesses/claude-code/adapter.mjs";
import * as codex from "../../harnesses/codex/adapter.mjs";
import { withTempBuild } from "../../scripts/lib/adapters/index.mjs";
import { buildBehavioralConfig, buildTriggerConfig } from "../../scripts/lib/eval-builder.mjs";
import { pathExists, readJson } from "../../scripts/lib/fs-utils.mjs";
import { readHarnessListing } from "../../scripts/lib/listings.mjs";
import { loadRegistry } from "../../scripts/lib/registry.mjs";

const REPO_ROOT = process.cwd();
const EVALS_ROOT = join(REPO_ROOT, "evals");

async function walkFiles(dir, { skipDirs = new Set() } = {}) {
  const out = [];
  if (!(await pathExists(dir))) return out;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      out.push(...(await walkFiles(join(dir, entry.name), { skipDirs })));
    } else {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

test("eval suites satisfy JSON schema and reference valid registry skills", async () => {
  const modelsCfg = await readJson(join(EVALS_ROOT, "models.json"));
  assert.ok(Array.isArray(modelsCfg.models) && modelsCfg.models.length > 0, "evals/models.json: models must be non-empty");
  assert.equal(typeof modelsCfg.judge, "string", "evals/models.json: judge must be a string");

  const registry = await loadRegistry(join(REPO_ROOT, "registry.json"));
  const validSkills = new Set();
  for (const plugin of registry.plugins) {
    for (const rel of plugin.resources?.skills ?? []) {
      validSkills.add(`${plugin.name}:${rel.split("/").at(-1)}`);
    }
  }

  const pluginDirs = (await readdir(EVALS_ROOT, { withFileTypes: true }))
    .filter((e) => e.isDirectory() && e.name !== "results")
    .map((e) => e.name)
    .sort();
  assert.ok(pluginDirs.length >= 5, "expected at least 5 plugin eval directories");

  for (const plugin of pluginDirs) {
    const dir = join(EVALS_ROOT, plugin);
    const triggersPath = join(dir, "triggers.json");
    const behavioralPath = join(dir, "behavioral.json");
    assert.ok(
      (await pathExists(triggersPath)) || (await pathExists(behavioralPath)),
      `evals/${plugin} must contain triggers.json or behavioral.json`,
    );

    if (await pathExists(triggersPath)) {
      const suite = await readJson(triggersPath);
      assert.equal(suite.plugin, plugin, `${triggersPath}: plugin mismatch`);
      assert.ok(Array.isArray(suite.cases) && suite.cases.length > 0, `${triggersPath}: cases must be non-empty`);
      const ids = new Set();
      for (const c of suite.cases) {
        assert.equal(typeof c.id, "string");
        assert.ok(!ids.has(c.id), `${triggersPath}: duplicate case id ${c.id}`);
        ids.add(c.id);
        assert.equal(typeof c.prompt, "string");
        assert.ok(c.prompt.trim().length > 0, `${triggersPath}:${c.id}: empty prompt`);
        assert.ok(
          c.expect_skill === "NONE" || validSkills.has(c.expect_skill),
          `${triggersPath}:${c.id}: unknown expect_skill ${c.expect_skill}`,
        );
      }
    }

    if (await pathExists(behavioralPath)) {
      const suite = await readJson(behavioralPath);
      assert.equal(suite.plugin, plugin, `${behavioralPath}: plugin mismatch`);
      assert.ok(Array.isArray(suite.cases) && suite.cases.length > 0, `${behavioralPath}: cases must be non-empty`);
      const ids = new Set();
      for (const c of suite.cases) {
        assert.equal(typeof c.id, "string");
        assert.ok(!ids.has(c.id), `${behavioralPath}: duplicate case id ${c.id}`);
        ids.add(c.id);
        assert.ok(validSkills.has(c.skill), `${behavioralPath}:${c.id}: unknown skill ${c.skill}`);
        assert.equal(typeof c.user_prompt, "string");
        assert.ok(Array.isArray(c.assert) && c.assert.length > 0, `${behavioralPath}:${c.id}: assert must be non-empty`);
        if (c.fixture_file) {
          assert.ok(
            await pathExists(join(dir, c.fixture_file)),
            `${behavioralPath}:${c.id}: missing fixture_file ${c.fixture_file}`,
          );
        }
      }
    }

    // Ensure no legacy prompt.md or graders/ folders remain.
    const files = await walkFiles(dir);
    for (const file of files) {
      assert.ok(!file.endsWith("/prompt.md") && !file.includes("/graders/"), `legacy eval file remains: ${file}`);
    }
  }
});

test("readHarnessListing excludes hidden skills and behavioral builder inlines templates and resolves skill_ref", async () => {
  const registry = await loadRegistry(join(REPO_ROOT, "registry.json"));
  const cadenceDir = join(EVALS_ROOT, "cadence");
  const triggerSuite = await readJson(join(cadenceDir, "triggers.json"));
  const behavioralSuite = await readJson(join(cadenceDir, "behavioral.json"));

  await withTempBuild({ repoRoot: REPO_ROOT, registry, adapters: [claudeCode, codex] }, async ({ outRoot }) => {
    for (const harness of ["claude-code", "codex"]) {
      const { skills } = await readHarnessListing(outRoot, harness);
      const canonicalIds = skills.map((s) => s.canonicalId);
      assert.ok(!canonicalIds.includes("cadence:setup"), `${harness}: hidden cadence:setup must be excluded`);
      assert.ok(canonicalIds.includes("cadence:plan"), `${harness}: visible cadence:plan must be included`);
      assert.ok(canonicalIds.includes("cadence:review"), `${harness}: visible cadence:review must be included`);

      const planEntry = skills.find((s) => s.canonicalId === "cadence:plan");
      assert.equal(planEntry.id, harness === "codex" ? "$cadence:plan" : "cadence:plan");

      const triggerCfg = await buildTriggerConfig({ outRoot, harness, suite: triggerSuite });
      assert.equal(typeof triggerCfg.prompts[0].raw, "string", `${harness}: prompt must use Promptfoo { raw } object`);
      assert.equal(triggerCfg.providers[0].config.showThinking, false, `${harness}: showThinking must be false`);
      // Promptfoo wraps single-line javascript assertions and transforms in `return (...)`.
      assert.doesNotThrow(() => new Function("output", `return (${triggerCfg.defaultTest.options.transform})`));
      for (const t of triggerCfg.tests) {
        for (const a of t.assert.filter((x) => x.type === "javascript")) {
          assert.doesNotThrow(() => new Function("output", "context", `return (${a.value})`), `${harness}:${t.description} JS assertion must compile as expression`);
        }
      }
      const systemPrompt = triggerCfg.defaultTest.vars.system_prompt;
      assert.ok(!systemPrompt.includes("cadence:setup"), `${harness}: trigger catalog must exclude cadence:setup`);
      assert.ok(systemPrompt.includes(planEntry.id), `${harness}: trigger catalog must list ${planEntry.id}`);

      const behCfg = await buildBehavioralConfig({
        repoRoot: REPO_ROOT,
        outRoot,
        harness,
        suite: behavioralSuite,
        suiteDir: cadenceDir,
        registry,
      });

      assert.equal(behCfg.defaultTest.options.provider.config.apiBaseUrl, "https://openrouter.ai/api/v1");
      assert.equal(behCfg.defaultTest.options.provider.config.apiKeyEnvar, "OPENROUTER_API_KEY");
      assert.ok(!JSON.stringify(behCfg).includes("sk-or-"), "config must never serialize API keys");
      for (const t of behCfg.tests) {
        for (const a of t.assert.filter((x) => x.type === "javascript")) {
          assert.doesNotThrow(() => new Function("output", "context", `return (${a.value})`), `${harness}:${t.description} JS assertion must compile as expression`);
        }
      }

      const missingConfigCase = behCfg.tests.find((t) => t.description === "missing-config-stops");
      assert.ok(missingConfigCase, "missing-config-stops case must exist");
      for (const tpl of [
        "../../templates/config-schema.md",
        "../../templates/horizons.md",
        "../../templates/connectors.md",
        "../../templates/confirmation-gate.md",
      ]) {
        assert.ok(
          missingConfigCase.vars.system_prompt.includes(`Referenced Document: ${tpl}`),
          `${harness}: behavioral prompt must inline ${tpl}`,
        );
      }
      const expectedRef = harness === "codex" ? "$cadence:setup" : "/cadence:setup";
      const icontainsAssert = missingConfigCase.assert.find((a) => a.type === "icontains");
      assert.equal(icontainsAssert.value, expectedRef, `${harness}: {{skill_ref:cadence:setup}} must resolve to ${expectedRef}`);
    }
  });
});

test("eval CLI --dry-run succeeds offline without OPENROUTER_API_KEY and live mode exits 2 without key", async () => {
  const cleanEnv = { ...process.env };
  delete cleanEnv.OPENROUTER_API_KEY;

  const dryRunDir = join(EVALS_ROOT, "results", "dry-run");
  const expectedFiles = [
    "cadence-triggers-claude-code.json",
    "cadence-triggers-antigravity.json",
    "cadence-behavioral-claude-code.json",
    "cadence-behavioral-antigravity.json",
  ];

  try {
    const dry = spawnSync(process.execPath, [join(REPO_ROOT, "scripts", "eval.mjs"), "cadence", "--dry-run"], {
      cwd: REPO_ROOT,
      env: cleanEnv,
      encoding: "utf8",
    });
    assert.equal(dry.status, 0, `--dry-run failed: ${dry.stderr || dry.stdout}`);
    for (const file of expectedFiles) {
      const fullPath = join(dryRunDir, file);
      assert.ok(await pathExists(fullPath), `expected dry-run config ${file}`);
      const parsed = await readJson(fullPath);
      assert.ok(Array.isArray(parsed.tests) && parsed.tests.length > 0, `${file} must contain tests`);
    }

    const noKey = spawnSync(process.execPath, [join(REPO_ROOT, "scripts", "eval.mjs"), "cadence"], {
      cwd: REPO_ROOT,
      env: cleanEnv,
      encoding: "utf8",
    });
    assert.equal(noKey.status, 2, "missing OPENROUTER_API_KEY without --dry-run must exit 2");
    assert.match(noKey.stderr, /OPENROUTER_API_KEY/);
  } finally {
    await rm(dryRunDir, { recursive: true, force: true });
  }
});

test("evals and eval scripts contain no hardcoded home paths, personal emails, or API keys", async () => {
  const targets = [
    ...(await walkFiles(EVALS_ROOT, { skipDirs: new Set(["results"]) })),
    join(REPO_ROOT, "scripts", "eval.mjs"),
    join(REPO_ROOT, "scripts", "lib", "eval-builder.mjs"),
    join(REPO_ROOT, "scripts", "lib", "listings.mjs"),
  ];

  const forbidden = [
    { label: "macOS home path", re: /\/Users\/[A-Za-z0-9._-]+/ },
    { label: "Linux home path", re: /\/home\/[A-Za-z0-9._-]+/ },
    { label: "personal email", re: /[A-Za-z0-9._%+-]+@(?:gmail|icloud|yahoo|outlook|hotmail)\.com/i },
    { label: "secret key prefix", re: /\b(?:sk-or-|sk-ant-|sk-proj-|ghp_)[A-Za-z0-9_-]*/ },
  ];

  const violations = [];
  for (const file of targets) {
    const text = await readFile(file, "utf8");
    for (const { label, re } of forbidden) {
      const match = text.match(re);
      if (match) violations.push(`${file}: contains ${label} (${match[0]})`);
    }
  }

  assert.deepEqual(violations, []);
});
