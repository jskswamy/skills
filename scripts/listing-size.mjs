import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { HARNESS_RULES, readHarnessListing } from "./lib/listings.mjs";

// Codex cuts a $skill body off at 8,000 bytes, and reference rewriting can grow a generated
// copy past its source, so check every generated SKILL.md: dist/<harness>/plugins/<plugin>/<dir>/<skill>/SKILL.md.
const SKILL_MAX = 8000;

export async function skillSizeErrors(outRoot) {
  const errors = [];
  for (const rel of (await readdir(join(outRoot, "dist"), { recursive: true })).sort()) {
    const parts = rel.split(/[\\/]/);
    if (parts.length !== 6 || parts[1] !== "plugins" || parts[5] !== "SKILL.md") continue;
    const bytes = (await readFile(join(outRoot, "dist", rel))).length;
    if (bytes > SKILL_MAX) errors.push(`${parts[0]} ${parts[2]}:${parts[4]}: SKILL.md is ${bytes} bytes (max ${SKILL_MAX})`);
  }
  return errors;
}

export async function listingSize(outRoot) {
  const sizes = {};
  for (const harness of Object.keys(HARNESS_RULES)) {
    const { skills, agents } = await readHarnessListing(outRoot, harness);
    sizes[harness] = {
      chars: [...skills, ...agents].reduce((sum, item) => sum + item.chars, 0),
      skills: skills.length,
      agents: agents.length,
    };
  }
  return sizes;
}
