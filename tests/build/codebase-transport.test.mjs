import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const consumers = [
  "skills/refactor/scan/SKILL.md",
  ...["ask", "graph", "impact", "index", "explore", "capabilities", "seams", "architecture", "tour", "domain", "hotspots", "dead-code"].map(name => `skills/codebase/${name}/SKILL.md`),
  "skills/commit-tools/review-commits/SKILL.md",
  "skills/gate/check/SKILL.md",
  "agents/refactor/scanner.md",
  "agents/gate/threat-modeler.md",
  "agents/gate/logic-reviewer.md",
  "agents/gate/hygiene-reviewer.md",
];

for (const path of consumers) {
  test(`${path} defines MCP-first automatic CLI fallback`, async () => {
    const text = await readFile(path, "utf8");
    assert.match(text, /## Codebase Transport/);
    assert.match(text, /MCP.*(?:first|prefer)/i);
    assert.match(text, /command -v codebase-memory-mcp/);
    assert.match(text, /codebase-memory-mcp cli --json list_projects/);
    assert.match(text, /automatically.*CLI/i);
    assert.match(text, /isError/);
    assert.match(text, /content\[\]/);
    assert.match(text, /indexing.*errors.*not.*transport/i);
    assert.doesNotMatch(text, /MCP server (?:is )?(?:not available|unreachable)[^\n]*→ print and exit/);
    assert.doesNotMatch(text, /codebase-memory-mcp not found\./);
  });
}

test("refactor dispatch carries transport to scanners", async () => {
  const scan = await readFile("skills/refactor/scan/SKILL.md", "utf8");
  const agent = await readFile("agents/refactor/scanner.md", "utf8");
  assert.match(scan, /subagent prompt must include:[\s\S]*codebase_transport/);
  assert.match(agent, /codebase_transport.*mcp.*cli/);
});

test("commit review only disables semantic analysis after both transports fail", async () => {
  const text = await readFile("skills/commit-tools/review-commits/SKILL.md", "utf8");
  assert.match(text, /both MCP and CLI.*unavailable/);
  assert.doesNotMatch(text, /If the MCP server is \*\*not available\*\*/);
});

test("gate dispatch carries transport to graph-using reviewers", async () => {
  const check = await readFile("skills/gate/check/SKILL.md", "utf8");
  assert.match(check, /### Step 5:[\s\S]*Pass bounded payload[\s\S]*codebase_transport/);
  for (const agentPath of [
    "agents/gate/threat-modeler.md",
    "agents/gate/logic-reviewer.md",
    "agents/gate/hygiene-reviewer.md",
  ]) {
    const agent = await readFile(agentPath, "utf8");
    assert.match(agent, /codebase_transport.*mcp.*cli.*none/i, agentPath);
  }
});
