import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { withTempBuild } from "../../scripts/lib/adapters/index.mjs";
import { pathExists, readJson } from "../../scripts/lib/fs-utils.mjs";
import { loadRegistry } from "../../scripts/lib/registry.mjs";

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
  assert.match(bundle, /--diff-filter=ACMR.*skip if empty/i);
  assert.match(bundle, /pre-commit run\b/);
  assert.match(skill, /Never drop tracked source files/i);
  assert.match(skill, /tracked\/staged\/committed secret data files.*Must fix/i);
  assert.match(bundle, /lexical.*--config[\s\S]*escaping in-repo symlink/i);

  // Config canonicalization and rule loading happen BEFORE Step 2 Phase 0
  const configLoadIdx = skill.indexOf("references/config-and-rules.md");
  const step2Idx = skill.indexOf("### Step 2:");
  assert.ok(configLoadIdx >= 0 && step2Idx >= 0 && configLoadIdx < step2Idx);

  // Phase 0 untrusted-source, dirty-tree, and workspace mutation guards
  assert.match(bundle, /confirm.*before executing|ask.*confirm/i);
  assert.match(bundle, /git status --porcelain -uall/);
  assert.match(bundle, /git diff --cached/);
  assert.match(skill, /union of `changed_files` and `dirty_files`/i);

  // Dispatch tier ordering strictly precedes --model selection inside Step 4
  const step4Start = skill.indexOf("### Step 4:");
  assert.ok(step4Start >= 0);
  const step4 = skill.slice(step4Start);
  const tierIdx = step4.indexOf("Detect dispatch tier");
  const modelIdx = step4.indexOf("`--model <name>`:");
  assert.ok(tierIdx >= 0 && modelIdx >= 0 && tierIdx < modelIdx);
  assert.match(bundle, /Tier 1[\s\S]*Tier 2[\s\S]*Tier 3/);
  assert.match(bundle, /announce.*inherit|inherit.*announce/i);
  assert.doesNotMatch(bundle, /cross-harness review/i);

  // Rule coexistence, deletion/dirty baseline tampering guard, containment, nonce fence, and custom reviewer bounds
  assert.match(bundle, /\.greptile\/\*\*/);
  assert.match(bundle, /including `D` deletions/i);
  assert.match(bundle, /git show <base>:|git show HEAD:/);
  assert.match(bundle, /realpath/i);
  assert.match(bundle, /16 KB/);
  assert.match(bundle, /custom reviewers.*<= 4|<= 4.*custom reviewers/i);
  assert.match(bundle, /<repo-rules-<nonce>>/);
  assert.match(bundle, /threat-modeler.*auto.*always/i);

  // Inline fallback parity: CLI stdin protocol, shortcut carve-out, and v2 checks
  const fallback = await readFile("skills/gate/check/references/inline-fallback.md", "utf8");
  assert.match(fallback, /codebase-memory-mcp cli --json <tool>.*stdin/i);
  assert.match(fallback, /isError[\s\S]*content\[\]/);
  assert.match(fallback, /Lens 3:[\s\S]*\/\/ shortcut:/);
  assert.match(fallback, /pre-validator vs decoder equivalence/i);
  assert.match(fallback, /<<:/);
  assert.match(fallback, /### Spec & Invariant Check/);
  assert.match(fallback, /N-1 -> N -> N-1/);
  assert.match(fallback, /sibling parity/i);
  assert.match(fallback, /assertion strength/i);

  // Coupled confidence score and strict 5-step Verdict partition
  assert.match(bundle, /unique_blockers/);
  assert.match(bundle, /INCOMPLETE COVERAGE/);
  assert.match(bundle, /NEEDS FIXES/);
  assert.match(bundle, /READY WITH NOTES/);
  assert.match(bundle, /\*\*`READY`\*\*/);
  assert.match(bundle, /merge-base/);

  // Gate v2 capabilities: impact closure, Phase 0 hardening, --spec/invariants, transition safety, cross-lens synthesis, budgets
  assert.match(skill, /references\/phase0-hardening\.md/);
  assert.match(skill, /references\/impact-closure\.md/);
  assert.match(skill, /--spec <path>/);
  assert.match(bundle, /git-common-dir/);
  assert.match(bundle, /impact_closure/);
  assert.match(bundle, /1,500/);
  assert.match(bundle, /-race -shuffle=on -count=2/);
  assert.match(bundle, /## Invariants/);
  assert.match(bundle, /## Budgets/);
  assert.match(bundle, /## Learned Invariants/);
  assert.match(bundle, /Cross-Lens Synthesis/i);
  assert.match(bundle, /Adversarial challenge/i);
  assert.match(bundle, /\*\*Reversibility:\*\*/);
});

test("gate agents enforce read-only contracts and required output schemas", async () => {
  const docAuditor = await readFile("agents/gate/doc-auditor.md", "utf8");
  assert.match(docAuditor, /^tools:\s*Read,\s*Grep,\s*Glob$/m);
  assert.match(docAuditor, /### Doc-Sync Audit/);

  for (const role of ["threat-modeler", "logic-reviewer", "hygiene-reviewer"]) {
    const text = await readFile(`agents/gate/${role}.md`, "utf8");
    assert.match(text, /^disallowedTools:\s*Write,\s*Edit,\s*NotebookEdit$/m, role);
  }

  const threatModeler = await readFile("agents/gate/threat-modeler.md", "utf8");
  assert.match(threatModeler, /Threat Risk:/);
  assert.match(threatModeler, /Validated\? no/);
  assert.match(threatModeler, /Must fix/);
  assert.match(threatModeler, /Pre-validator vs decoder equivalence/i);
  assert.match(threatModeler, /<<:/);

  const logicReviewer = await readFile("agents/gate/logic-reviewer.md", "utf8");
  assert.match(logicReviewer, /### Callers & Callees Checked/);
  assert.match(logicReviewer, /### Spec & Invariant Check/);
  assert.match(logicReviewer, /N-1 -> N -> N-1/);

  const hygieneReviewer = await readFile("agents/gate/hygiene-reviewer.md", "utf8");
  assert.match(hygieneReviewer, /sibling parity/i);
  assert.match(hygieneReviewer, /assertion strength/i);

  for (const role of ["threat-modeler", "logic-reviewer", "hygiene-reviewer", "doc-auditor"]) {
    const text = await readFile(`agents/gate/${role}.md`, "utf8");
    assert.match(text, /read-only/i, role);
    assert.match(text, /### Findings[\s\S]*None\./, role);
  }
});

test("gate:learn enforces hidden frontmatter, regression-test-first tiering, and bounded Learned Invariants", async () => {
  const skill = await readFile("skills/gate/learn/SKILL.md", "utf8");

  assert.match(skill, /^disable-model-invocation:\s*true$/m);
  assert.match(skill, /--pr <num>/);
  assert.match(skill, /\^\[1-9\]\[0-9\]\*\$/);
  assert.match(skill, /--method GET/);
  assert.match(skill, /untrusted data/i);
  assert.match(skill, /<\/repo-rules/);
  assert.match(skill, /--file <path>/);
  assert.match(skill, /16 KB/);
  assert.match(skill, /Tier A.*Regression/i);
  assert.match(skill, /## Learned Invariants/);
  assert.match(skill, /<= 25/);
  assert.match(skill, /confirm/i);
  assert.match(skill, /gate:threat-modeler/);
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

test("gate builds cleanly across all ADAPTERS: agent rewrites, hidden setup, Codex README, and craft:build integration", async () => {
  const craftSource = await readFile("skills/craft/build/SKILL.md", "utf8");
  assert.match(craftSource, /if `gate` is installed.*\/gate:check --base "\$STORY_BASE_SHA"/i);
  assert.match(craftSource, /\/gate:check --working.*--no-commit/i);
  assert.match(craftSource, /if `gate` is not installed.*skip/i);
  assert.match(craftSource, /NEEDS FIXES.*INCOMPLETE COVERAGE.*blocks `bd close`/i);
  assert.match(craftSource, /never bypassed by `--auto`/i);
  assert.ok(
    craftSource.indexOf("**Gate Check**") < craftSource.indexOf("**Polish Commits**"),
    "Gate Check must run before Commit Polish",
  );

  const registry = await loadRegistry("registry.json");
  await withTempBuild({ repoRoot: ".", registry }, async ({ outRoot, report }) => {
    assert.deepEqual(
      report.errors().filter((e) => e.plugin === "gate"),
      [],
    );

    // Claude Code keeps gate:<role>
    const claudeSkill = await readFile(join(outRoot, "dist/claude-code/plugins/gate/skills/check/SKILL.md"), "utf8");
    for (const role of ["threat-modeler", "logic-reviewer", "hygiene-reviewer", "doc-auditor"]) {
      assert.match(claudeSkill, new RegExp(`gate:${role}`));
    }

    // Antigravity, OpenCode, omp, and Pi rewrite gate:<role> -> gate-<role> in SKILL.md and references/*.md
    for (const harness of ["antigravity", "opencode", "omp", "pi"]) {
      for (const rel of [
        "SKILL.md",
        "references/config-and-rules.md",
        "references/scoring-and-report.md",
        "references/impact-closure.md",
        "references/phase0-hardening.md",
      ]) {
        const text = await readFile(join(outRoot, `dist/${harness}/plugins/gate/skills/check/${rel}`), "utf8");
        assert.match(text, /gate-threat-modeler/, `${harness}/${rel}`);
        assert.doesNotMatch(text, /gate:(?:threat-modeler|logic-reviewer|hygiene-reviewer|doc-auditor)/, `${harness}/${rel}`);
      }
      const learnText = await readFile(join(outRoot, `dist/${harness}/plugins/gate/skills/learn/SKILL.md`), "utf8");
      assert.match(learnText, /gate-threat-modeler/, `${harness}/learn`);
      assert.doesNotMatch(learnText, /gate:(?:threat-modeler|logic-reviewer|hygiene-reviewer|doc-auditor)/, `${harness}/learn`);
    }

    // Hidden gate:setup and gate:learn across harnesses
    for (const hidden of ["setup", "learn"]) {
      const codexYaml = await readFile(
        join(outRoot, `dist/codex/plugins/gate/codex-skills/${hidden}/agents/openai.yaml`),
        "utf8",
      );
      assert.match(codexYaml, /allow_implicit_invocation:\s*false/, hidden);
      assert.equal(await pathExists(join(outRoot, `dist/pi/plugins/gate/prompts/gate-${hidden}.md`)), false, hidden);
      assert.equal(await pathExists(join(outRoot, `dist/omp/plugins/gate/commands/${hidden}.md`)), false, hidden);

      const resources = await readJson(join(outRoot, "dist/opencode/plugins/gate/resources.json"));
      assert.equal(resources.skills.find((s) => s.id === `gate-${hidden}`)?.autoinvoke, false, hidden);

      assert.ok(
        report.entries.some(
          (e) => e.plugin === "gate" && e.harness === "agent-plugins" && e.resource === hidden && e.status === "degraded",
        ),
        hidden,
      );
    }

    // Codex README Harness Support table does not falsify Claude Code row with $gate:
    const codexReadme = await readFile(join(outRoot, "dist/codex/plugins/gate/README.md"), "utf8");
    assert.match(codexReadme, /\| Claude Code \| `\/<plugin>:<skill>`/);

    // craft:build /gate:check rewrites cleanly across harnesses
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
  });
});
