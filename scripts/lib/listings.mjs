import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathExists, readJson } from "./fs-utils.mjs";
import { parseFrontmatter } from "./skills.mjs";
import { derivedId } from "./transforms/names.mjs";

// What each harness lists to the model on every request, read from the generated tree: the
// name and listed description fields of every skill and agent the model can see. Lengths are
// JS string lengths of the parsed values. See docs/specs/2026-11-13-listing-diet-design.md.
export const HARNESS_RULES = {
  "claude-code": { skills: "skills", fields: ["name", "description", "when_to_use"], agents: "agents" },
  antigravity: { skills: "skills", fields: ["name", "description"], agents: "agents" },
  omp: { skills: "skills", fields: ["name", "description"], agents: "agents" },
  pi: { skills: "skills", fields: ["name", "description"] },
  codex: { skills: "codex-skills", fields: ["name", "description"] },
  "agent-plugins": { skills: "skills", fields: ["name", "description"], hidesNothing: true },
  opencode: { resources: true },
};

const fieldChars = (fm, fields) => fields.reduce((sum, key) => sum + (typeof fm?.[key] === "string" ? fm[key].length : 0), 0);
const dirs = async (path) => ((await pathExists(path)) ? (await readdir(path, { withFileTypes: true })).filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name)) : []);

async function skillHidden(harness, dir, fm) {
  if (harness === "codex") {
    const policy = join(dir, "agents", "openai.yaml");
    return (await pathExists(policy)) && /allow_implicit_invocation:\s*false/.test(await readFile(policy, "utf8"));
  }
  return String(fm?.["disable-model-invocation"]) === "true";
}

function renderSkillId(harness, plugin, skill, fmName) {
  if (harness === "codex") return `$${plugin}:${skill}`;
  if (harness === "pi" || harness === "opencode") return fmName || derivedId(plugin, skill);
  return `${plugin}:${skill}`;
}

export function builtSkillPath(outRoot, harness, plugin, skill) {
  const skillsDir = harness === "codex" ? "codex-skills" : "skills";
  return join(outRoot, "dist", harness, "plugins", plugin, skillsDir, skill, "SKILL.md");
}

async function readPluginListing(harness, rule, plugin, root) {
  const skills = [];
  const agents = [];

  if (rule.resources) {
    // OpenCode lists from resources.json; autoinvoke:false leaves a skill out.
    const res = await readJson(join(root, "resources.json"));
    for (const skill of res.skills ?? []) {
      if (skill.autoinvoke === false) continue;
      const skillName = String(skill.path ?? "").split("/")[1] ?? skill.name;
      const name = skill.name ?? "";
      const description = skill.description ?? "";
      skills.push({
        plugin,
        skill: skillName,
        id: name,
        canonicalId: `${plugin}:${skillName}`,
        description,
        chars: name.length + description.length,
        skillDir: join(root, "skills", skillName),
      });
    }
    for (const agent of res.agents ?? []) {
      const id = agent.id ?? "";
      const description = agent.description ?? "";
      agents.push({
        plugin,
        id,
        description,
        chars: id.length + description.length,
      });
    }
    return { skills, agents };
  }

  for (const entry of await dirs(join(root, rule.skills))) {
    const dir = join(root, rule.skills, entry.name);
    const fm = parseFrontmatter(await readFile(join(dir, "SKILL.md"), "utf8"));
    if (!rule.hidesNothing && (await skillHidden(harness, dir, fm))) continue;
    const description = [fm?.description, rule.fields.includes("when_to_use") ? fm?.when_to_use : undefined]
      .filter((v) => typeof v === "string" && v.trim() !== "")
      .join(" ");
    skills.push({
      plugin,
      skill: entry.name,
      id: renderSkillId(harness, plugin, entry.name, typeof fm?.name === "string" ? fm.name : ""),
      canonicalId: `${plugin}:${entry.name}`,
      description,
      chars: fieldChars(fm, rule.fields),
      skillDir: dir,
    });
  }

  if (rule.agents && (await pathExists(join(root, rule.agents)))) {
    const files = (await readdir(join(root, rule.agents))).filter((f) => f.endsWith(".md")).sort();
    for (const file of files) {
      const fm = parseFrontmatter(await readFile(join(root, rule.agents, file), "utf8"));
      if (typeof fm?.description !== "string") continue;
      agents.push({
        plugin,
        id: typeof fm?.name === "string" ? fm.name : file.replace(/\.md$/, ""),
        description: fm.description,
        chars: fieldChars(fm, ["name", "description"]),
      });
    }
  }

  return { skills, agents };
}

export async function readHarnessListing(outRoot, harness) {
  const rule = HARNESS_RULES[harness];
  if (!rule) throw new Error(`unknown harness: ${harness}`);
  const base = join(outRoot, "dist", harness, "plugins");
  const skills = [];
  const agents = [];
  for (const entry of await dirs(base)) {
    const listing = await readPluginListing(harness, rule, entry.name, join(base, entry.name));
    skills.push(...listing.skills);
    agents.push(...listing.agents);
  }
  return { skills, agents };
}
