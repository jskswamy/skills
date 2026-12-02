import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import * as agentPlugins from "../../harnesses/agent-plugins/adapter.mjs";
import * as antigravity from "../../harnesses/antigravity/adapter.mjs";
import * as claudeCode from "../../harnesses/claude-code/adapter.mjs";
import * as codex from "../../harnesses/codex/adapter.mjs";
import * as omp from "../../harnesses/omp/adapter.mjs";
import * as opencode from "../../harnesses/opencode/adapter.mjs";
import * as pi from "../../harnesses/pi/adapter.mjs";
import { withTempBuild } from "../../scripts/lib/adapters/index.mjs";
import { loadRegistry } from "../../scripts/lib/registry.mjs";

const exists = (p) => access(p).then(() => true, () => false);

async function readSkillBundle(dir) {
  const refDir = join(dir, "references");
  const refs = (await readdir(refDir).catch(() => [])).filter((f) => f.endsWith(".md")).sort();
  const files = [join(dir, "SKILL.md"), ...refs.map((f) => join(refDir, f))];
  return (await Promise.all(files.map((p) => readFile(p, "utf8")))).join("\n");
}

test("gate:check enforces zero-config, diff-scope, Phase 0, and security invariants", async () => {
  const skill = await readFile("skills/gate/check/SKILL.md", "utf8");
  const bundle = await readSkillBundle("skills/gate/check");

  // Zero-config and diff scope guards
  assert.match(bundle, /zero-config|no configuration files/i);
  assert.match(bundle, /--staged.*--working.*--base/i);
  assert.match(bundle, /origin\/HEAD/);
  assert.match(bundle, /unborn|rev-parse --verify HEAD/i);
  assert.match(bundle, /--diff-filter=ACMR/);
  assert.match(bundle, /pre-commit run\b/);

  // Phase 0 untrusted-source and workspace mutation guards
  assert.match(bundle, /confirm.*before executing|ask.*confirm/i);
  assert.match(bundle, /git status --porcelain -uall/);
  assert.match(bundle, /git diff --cached/);

  // Dispatch tier ordering before model selection, and no cross-harness CLI shelling
  assert.ok(skill.indexOf("Step 4") < skill.indexOf("Step 5"));
  assert.match(bundle, /Tier 1[\s\S]*Tier 2[\s\S]*Tier 3/);
  assert.match(bundle, /announce.*inherit|inherit.*announce/i);
  assert.doesNotMatch(bundle, /cross-harness review/i);

  // Rule coexistence, baseline tampering guard, and custom reviewer bounds
  assert.match(bundle, /\.greptile\/\*\*/);
  assert.match(bundle, /git show <base>:|git show HEAD:/);
  assert.match(bundle, /realpath/i);
  assert.match(bundle, /16 KB/);
  assert.match(bundle, /<= 4|at most 4/i);
  assert.match(bundle, /threat-modeler.*auto.*always/i);

  // Coupled confidence score and strict 5-step Verdict partition
  assert.match(bundle, /unique_blockers/);
  assert.match(bundle, /INCOMPLETE COVERAGE/);
  assert.match(bundle, /NEEDS FIXES/);
  assert.match(bundle, /READY WITH NOTES/);
  assert.match(bundle, /\bREADY\b/);
  assert.match(bundle, /merge-base/);
});

test("gate agents enforce read-only contracts and threat-modeler hard invariant", async () => {
  const docAuditor = await readFile("agents/gate/doc-auditor.md", "utf8");
  assert.match(docAuditor, /^tools:\s*Read,\s*Grep,\s*Glob$/m);
  assert.match(docAuditor, /### Doc-Sync Audit/);

  const threatModeler = await readFile("agents/gate/threat-modeler.md", "utf8");
  assert.match(threatModeler, /^disallowedTools:\s*Write,\s*Edit,\s*NotebookEdit$/m);
  assert.match(threatModeler, /Threat Risk:/);
  assert.match(threatModeler, /Validated\? no/);
  assert.match(threatModeler, /Must fix/);

  for (const role of ["threat-modeler", "logic-reviewer", "hygiene-reviewer", "doc-auditor"]) {
    const text = await readFile(`agents/gate/${role}.md`, "utf8");
    assert.match(text, /read-only/i, role);
    assert.match(text, /### Findings[\s\S]*None\./, role);
  }
});

test("gate agent references rewrite cleanly across harnesses", async () => {
  const registry = await loadRegistry("registry.json");
  await withTempBuild(
    { repoRoot: ".", registry, adapters: [claudeCode, antigravity, opencode, omp, pi] },
    async ({ outRoot, report }) => {
      assert.deepEqual(
        report.errors().filter((e) => e.plugin === "gate"),
        [],
      );

      const claudeSkill = await readFile(join(outRoot, "dist/claude-code/plugins/gate/skills/check/SKILL.md"), "utf8");
      assert.match(claudeSkill, /gate:threat-modeler/);
      assert.match(claudeSkill, /gate:logic-reviewer/);
      assert.match(claudeSkill, /gate:hygiene-reviewer/);
      assert.match(claudeSkill, /gate:doc-auditor/);

      for (const [harness, path] of [
        ["antigravity", "dist/antigravity/plugins/gate/skills/check/SKILL.md"],
        ["opencode", "dist/opencode/plugins/gate/skills/check/SKILL.md"],
        ["omp", "dist/omp/plugins/gate/skills/check/SKILL.md"],
        ["pi", "dist/pi/plugins/gate/skills/check/SKILL.md"],
      ]) {
        const text = await readFile(join(outRoot, path), "utf8");
        assert.match(text, /gate-threat-modeler/, harness);
        assert.match(text, /gate-logic-reviewer/, harness);
        assert.match(text, /gate-hygiene-reviewer/, harness);
        assert.match(text, /gate-doc-auditor/, harness);
        assert.doesNotMatch(text, /gate:(?:threat-modeler|logic-reviewer|hygiene-reviewer|doc-auditor)/, harness);
      }
    },
  );
});

test("gate:setup enforces hidden frontmatter, 4-question interview, custom reviewers, and non-destructive merge", async () => {
  const skill = await readFile("skills/gate/setup/SKILL.md", "utf8");
  const bundle = await readSkillBundle("skills/gate/setup");

  assert.match(skill, /^disable-model-invocation:\s*true$/m);
  assert.match(skill, /references\/templates\.md/);
  assert.match(bundle, /--format.*gate.*greptile/i);
  assert.match(bundle, /Verification Commands/);
  assert.match(bundle, /Trust Boundaries/);
  assert.match(bundle, /Doc-Sync Pairs/);
  assert.match(bundle, /### Built-in Reviewers/);
  assert.match(bundle, /### Custom Reviewers/);
  assert.match(bundle, /non-destructively|never overwrite/i);
  assert.doesNotMatch(bundle, /^\s*agent:/m);
});

test("gate:setup hidden-skill behavior holds across all harnesses", async () => {
  const registry = await loadRegistry("registry.json");
  await withTempBuild(
    { repoRoot: ".", registry, adapters: [claudeCode, antigravity, opencode, omp, pi, codex, agentPlugins] },
    async ({ outRoot, report }) => {
      assert.deepEqual(
        report.errors().filter((e) => e.plugin === "gate"),
        [],
      );

      // Codex writes agents/openai.yaml to disable implicit invocation
      const codexYaml = await readFile(
        join(outRoot, "dist/codex/plugins/gate/codex-skills/setup/agents/openai.yaml"),
        "utf8",
      );
      assert.match(codexYaml, /allow_implicit_invocation:\s*false/);

      // Pi and omp omit prompt/command wrappers for hidden skills
      assert.equal(await exists(join(outRoot, "dist/pi/plugins/gate/prompts/gate-setup.md")), false);
      assert.equal(await exists(join(outRoot, "dist/omp/plugins/gate/commands/setup.md")), false);

      // OpenCode marks gate-setup autoinvoke: false
      const resources = JSON.parse(await readFile(join(outRoot, "dist/opencode/plugins/gate/resources.json"), "utf8"));
      const setupSkill = resources.skills.find((s) => s.id === "gate-setup");
      assert.equal(setupSkill?.autoinvoke, false);

      // Agent Plugins emits a degraded note because 1.0.0 cannot hide skills
      assert.ok(
        report
          .entries
          .some((e) => e.plugin === "gate" && e.harness === "agent-plugins" && e.resource === "setup" && e.status === "degraded"),
      );
    },
  );
});

test("craft:build Step 8 recommends /gate:check optionally and rewrites across harnesses", async () => {
  const source = await readFile("skills/craft/build/SKILL.md", "utf8");
  assert.match(source, /if `gate` is installed.*\/gate:check/i);

  const registry = await loadRegistry("registry.json");
  await withTempBuild(
    { repoRoot: ".", registry, adapters: [claudeCode, antigravity, opencode, omp, pi, codex] },
    async ({ outRoot }) => {
      for (const [harness, path, expected] of [
        ["claude-code", "dist/claude-code/plugins/craft/skills/build/SKILL.md", /\/gate:check/],
        ["antigravity", "dist/antigravity/plugins/craft/skills/build/SKILL.md", /\/gate:check/],
        ["omp", "dist/omp/plugins/craft/skills/build/SKILL.md", /\/gate:check/],
        ["pi", "dist/pi/plugins/craft/skills/build/SKILL.md", /\/gate-check/],
        ["opencode", "dist/opencode/plugins/craft/skills/build/SKILL.md", /\/gate-check/],
        ["codex", "dist/codex/plugins/craft/codex-skills/build/SKILL.md", /\$gate:check/],
      ]) {
        const text = await readFile(join(outRoot, path), "utf8");
        assert.match(text, expected, harness);
      }
    },
  );
});
