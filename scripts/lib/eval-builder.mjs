import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pathExists } from "./fs-utils.mjs";
import { builtSkillPath, readHarnessListing } from "./listings.mjs";
import { parseFrontmatter } from "./skills.mjs";
import { derivedId, referencePairs, rewriteReferences } from "./transforms/names.mjs";

const MODELS_CONFIG_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "evals", "models.json");
const MODELS_CONFIG = JSON.parse(readFileSync(MODELS_CONFIG_PATH, "utf8"));

export const DEFAULT_HARNESSES = ["claude-code", "antigravity"];
export const DEFAULT_MODELS = MODELS_CONFIG.models;
export const DEFAULT_JUDGE = MODELS_CONFIG.judge;

// Strips markdown code fences and any reasoning prefix so JSON assertions grade cleanly.
const STRIP_FENCES_TRANSFORM =
  '(() => { const s = String(output ?? "").trim(); const f = [...s.matchAll(/```(?:json)?\\s*(\\{[\\s\\S]*?\\})\\s*```/gi)]; if (f.length) return f.at(-1)[1].trim(); const m = [...s.matchAll(/\\{[^{}]*"skill"[^{}]*\\}/g)]; if (m.length) return m.at(-1)[0].trim(); return s.replace(/^```(?:json)?\\s*/i, "").replace(/\\s*```$/i, "").trim(); })()';

const LOCAL_DOC_REF = /(?:^|[\s`("'])((?:\.\.\/\.\.\/templates|references|styles)\/[A-Za-z0-9._/-]+\.md)(?=$|[\s`)"',:;])/g;
const SKILL_REF_TOKEN = /\{\{skill_ref:([a-z0-9-]+:[a-z0-9-]+)\}\}/g;

function buildProviders(models) {
  return models.map((id) => ({
    id,
    config: { showThinking: false, max_tokens: 8192, reasoning: { effort: "low" } },
  }));
}

export function buildJudgeProvider(judgeModel = DEFAULT_JUDGE) {
  const bare = judgeModel.replace(/^openrouter:/, "");
  return {
    id: `openai:chat:${bare}`,
    config: {
      apiBaseUrl: "https://openrouter.ai/api/v1",
      apiKeyEnvar: "OPENROUTER_API_KEY",
      showThinking: false,
    },
  };
}

export async function hiddenSkillSet(repoRoot, registry) {
  const hidden = new Set();
  for (const plugin of registry.plugins ?? []) {
    for (const rel of plugin.resources?.skills ?? []) {
      const skillName = rel.split("/").at(-1);
      const text = await readFile(join(repoRoot, "skills", rel, "SKILL.md"), "utf8");
      const fm = parseFrontmatter(text);
      if (String(fm?.["disable-model-invocation"]) === "true") {
        hidden.add(`${plugin.name}:${skillName}`);
      }
    }
  }
  return hidden;
}

export function resolveSkillRef(canonicalRef, harness, pairs, hidden) {
  const slashRef = `/${canonicalRef}`;
  if (harness === "codex") return rewriteReferences(slashRef, pairs, { join: ":", sigil: "$" });
  if (harness === "pi") return rewriteReferences(slashRef, pairs, { join: "-", hidden });
  if (harness === "omp") return rewriteReferences(slashRef, pairs, { join: "-", keepSlash: true, hidden });
  if (harness === "opencode") return rewriteReferences(slashRef, pairs, { join: "-" });
  return slashRef;
}

function resolveAssertionTokens(assertions, harness, pairs, hidden) {
  return assertions.map((a) => {
    if (typeof a.value !== "string") return { ...a };
    return {
      ...a,
      value: a.value.replace(SKILL_REF_TOKEN, (_, ref) => resolveSkillRef(ref, harness, pairs, hidden)),
    };
  });
}

export async function inlineSkillDocs(builtSkillFile) {
  const skillText = await readFile(builtSkillFile, "utf8");
  const skillDir = dirname(builtSkillFile);
  const refs = [];
  const seen = new Set();
  for (const match of skillText.matchAll(LOCAL_DOC_REF)) {
    const rel = match[1];
    if (seen.has(rel)) continue;
    seen.add(rel);
    const abs = resolve(skillDir, rel);
    if (!(await pathExists(abs))) {
      throw new Error(`referenced doc ${rel} missing next to ${builtSkillFile}`);
    }
    const content = await readFile(abs, "utf8");
    refs.push({ rel, content });
  }
  return { skillText, refs };
}

export async function buildTriggerConfig({ outRoot, harness, suite, models = DEFAULT_MODELS }) {
  const { skills } = await readHarnessListing(outRoot, harness);
  const catalog = skills.map((s) => `- ${s.id}: ${s.description}`).join("\n");

  const aliasMap = {};
  for (const s of skills) {
    const keys = new Set([
      s.id,
      s.canonicalId,
      derivedId(s.plugin, s.skill),
      `/${s.canonicalId}`,
      `$${s.canonicalId}`,
      `/${derivedId(s.plugin, s.skill)}`,
    ]);
    for (const k of keys) aliasMap[k.toLowerCase()] = s.canonicalId;
  }

  const systemPrompt = [
    "You are an AI coding assistant skill router.",
    "Given the user's message and the list of available skills below, pick the single best skill that should be invoked, or NONE if no skill clearly applies.",
    'Respond ONLY with valid JSON matching {"skill": "<exact-skill-name-or-NONE>", "reason": "<one sentence>"}.',
    "",
    "Available skills:",
    catalog,
  ].join("\n");

  const aliasJson = JSON.stringify(aliasMap);

  const tests = suite.cases.map((c) => {
    const expected = c.expect_skill;
    const jsAssert = [
      `(() => {`,
      `const parsed = JSON.parse(output);`,
      `const raw = String(parsed.skill ?? "").trim();`,
      `const map = ${aliasJson};`,
      `const normalized = raw.toUpperCase() === "NONE" ? "NONE" : (map[raw.toLowerCase()] ?? raw.replace(/^[/\\$]/, ""));`,
      `if (normalized === ${JSON.stringify(expected)}) return true;`,
      `return { pass: false, score: 0, reason: \`expected ${expected}, got \${JSON.stringify(raw)} (normalized: \${normalized})\` };`,
      `})()`,
    ].join(" ");

    return {
      description: c.id,
      vars: { prompt: c.prompt },
      assert: [
        { type: "is-json" },
        { type: "javascript", value: jsAssert },
      ],
    };
  });

  return {
    description: `${suite.plugin} triggers (${harness})`,
    providers: buildProviders(models),
    prompts: [
      {
        label: `${suite.plugin} triggers (${harness})`,
        raw: '[{"role":"system","content":{{ system_prompt | dump }}},{"role":"user","content":{{ prompt | dump }}}]',
      },
    ],
    defaultTest: {
      vars: {
        system_prompt: systemPrompt,
      },
      options: {
        transform: STRIP_FENCES_TRANSFORM,
      },
    },
    tests,
  };
}

export async function buildBehavioralConfig({
  repoRoot,
  outRoot,
  harness,
  suite,
  suiteDir,
  registry,
  models = DEFAULT_MODELS,
  judge = DEFAULT_JUDGE,
}) {
  const pairs = referencePairs(registry);
  const hidden = await hiddenSkillSet(repoRoot, registry);

  const tests = [];
  for (const c of suite.cases) {
    const [pluginName, skillName] = c.skill.split(":");
    const builtFile = builtSkillPath(outRoot, harness, pluginName, skillName);
    if (!(await pathExists(builtFile))) {
      throw new Error(`built skill ${c.skill} not found for harness ${harness} at ${builtFile}`);
    }
    const { skillText, refs } = await inlineSkillDocs(builtFile);
    const systemParts = [
      "You are executing the following skill instructions faithfully.",
      "Layer 1 text-only evaluation: produce the exact user-facing response and/or proposed preview/commands without claiming tools executed.",
      "",
      `=== SKILL.md (${c.skill}, harness: ${harness}) ===`,
      skillText,
    ];
    for (const ref of refs) {
      systemParts.push("", `=== Referenced Document: ${ref.rel} ===`, ref.content);
    }

    const userParts = [];
    if (c.fixture_file) {
      const fixtureText = await readFile(join(suiteDir, c.fixture_file), "utf8");
      userParts.push("=== Environment & Tool Context Fixture ===", fixtureText.trim(), "");
    }
    userParts.push("=== User Request ===", c.user_prompt);

    tests.push({
      description: c.id,
      vars: {
        system_prompt: systemParts.join("\n"),
        user_message: userParts.join("\n"),
      },
      assert: resolveAssertionTokens(c.assert ?? [], harness, pairs, hidden),
    });
  }

  return {
    description: `${suite.plugin} behavioral (${harness})`,
    providers: buildProviders(models),
    prompts: [
      {
        label: `${suite.plugin} behavioral (${harness})`,
        raw: '[{"role":"system","content":{{ system_prompt | dump }}},{"role":"user","content":{{ user_message | dump }}}]',
      },
    ],
    defaultTest: {
      options: {
        provider: buildJudgeProvider(judge),
      },
    },
    tests,
  };
}
