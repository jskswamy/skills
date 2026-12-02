# `gate` Plugin Design Spec

Status: Approved (2026-12-02)

## 1. Problem, Goals & Terminology

Trunk-based development and fast pull-request loops suffer from slow push → wait for CI or automated PR review bots → fix → force-push cycles. The `gate` plugin adds a zero-config local pre-push / pre-merge quality and security gate (`/gate:check`) plus an optional repo-configuration scaffolder (`/gate:setup`) to `jskswamy/skills`.

### Goals
- **Zero-config by default:** Work out of the box in any git repository (any language or stack: Go, TypeScript, Python, Rust, Nix, IaC/Helm/Terraform, shell, or documentation repos) without requiring `.greptile/` or `.gate.md`.
- **Fail fast deterministically:** Run local pre-commit hooks and safe allowlisted verification commands before spending reviewer tokens.
- **Fresh-context parallel review:** Dispatch up to four read-only, language-agnostic reviewers (threat modeling, caller-aware logic, operational hygiene, and documentation synchronization) plus optional repo-configured custom reviewers in parallel fresh contexts, escalating to a higher-capability model tier when the active harness exposes one.
- **Optional single-source-of-truth overlays:** Auto-discover `.greptile/` (GitHub Greptile review/threat rules, read-only) and/or `.gate.md` (optional local overrides for verification commands, built-in reviewer toggles/triggers, custom additional reviewers, trust boundaries, doc-sync pairs, and ignore patterns) so local `/gate:check` and CI stay aligned without duplication.
- **Caller-aware analysis outside the diff:** Trace callers and callees outside modified lines using `codebase-memory-mcp` (MCP-first with automatic CLI fallback, read-only index-freshness checks, and `rg`/direct file-read fallback when unindexed).
- **Deterministic verdict and coupled confidence score (`1–5`):** Deduplicate findings, require concrete evidence, and prevent false `5/5` / `READY` verdicts when blockers, unmitigated threat vectors, disabled reviewers, skipped local checks, or failed reviewers exist.
- **Portable across all seven harnesses:** Ship cleanly to `claude-code`, `antigravity`, `opencode`, `pi`, `codex`, `omp`, and `agent-plugins`, using a 3-tier dispatch fallback (registered plugin agents → generic fresh-context subagents → sequential inline lenses).

### Non-Goals (Out of Scope)
- Modifying harness adapters (`harnesses/*/adapter.mjs`) or implementing static per-harness agent model tables (tracked separately in `docs/specs/2026-11-13-agent-models-design.md`).
- Shelling out to external third-party coding-agent CLIs from `/gate:check` (dropped from v1 for read-only safety and provider-consent hygiene).
- Adding lifecycle hooks (`hooks/gate/`); `gate` is strictly on-demand (`hooks: []`).
- Running `npm run build:release` or committing generated `dist/` trees and root marketplace catalogs (release-only per `CLAUDE.md`).
- Trigger evals (`evals/gate/`); deferred to a follow-up after initial ship.

### Terminology (Self-Contained Glossary)
- **Harnesses (`claude-code`, `antigravity`, `opencode`, `pi`, `codex`, `omp`, `agent-plugins`):** The seven AI coding-agent platforms built from canonical sources in `jskswamy/skills`. `claude-code`, `antigravity` (`agy` CLI), `opencode`, and `omp` carry native plugin subagents; `pi`, `codex`, and `agent-plugins` (the portable Agent Plugins 1.0.0 spec) do not (`agents: { mode: "none" }`, emitting a `degraded` notice during `npm run build`).
- **Wrappers (Pi prompt / `omp` command):** Thin generated Markdown files (`prompts/<id>.md` on Pi, `commands/<skill>.md` on `omp`) that expose a runnable skill as a slash command; skills with `disable-model-invocation: true` omit wrappers and are invoked via `/skill:<plugin>-<skill>`.
- **Greptile (`.greptile/` / `greptile.json`):** Third-party automated PR review service whose repo-local config (`config.json`, `rules.md`, `skills/*.md`) defines review rules and threat-model instructions.
- **`codebase-memory-mcp`:** Local code-graph server and CLI that indexes repository symbols and call edges, exposing `list_projects`, `index_status`, `detect_changes`, `search_graph`, `trace_path`, and `get_code_snippet` via MCP tools or `codebase-memory-mcp cli --json <tool>` (returning JSON with `isError` and `content[]`).
- **`.claude/codebase.local.md`:** Optional per-repo metadata file maintained by `codebase:index` recording `last_indexed_commit` and `dirty_hash` so skills can check graph freshness without modifying the index.
- **`// shortcut:` / `# shortcut:` comments:** Repository convention marking an intentional, scoped engineering tradeoff (e.g., a minimal parser with its stated limit) so reviewers do not flag it unless expected load or security boundaries cross its stated limit.
- **`Beads` & `craft` (`craft:build`):** `Beads` (`bd`) is the repository's local issue tracker storing epics and vertical-slice stories in `.beads/`. `craft` is a workflow plugin in this repo (`skills/craft/`) whose `craft:build` Step 8 runs post-story refactor scan, commit polish, and story close.
- **`commit-tools:validate-commits` & `refactor:scan`:** Existing sibling plugins in `jskswamy/skills`: `commit-tools:validate-commits` checks commit message style, AI-attribution leaks, and history hygiene; `refactor:scan` scans diffs/packages for Fowler refactoring opportunities and files Beads issues. `gate` complements them by vetting code security, caller-impact correctness, operational hygiene, and doc sync before push.
- **Picker line (`metadata.short-description`):** Concise (`<= 120`-char) command-picker summary required on every runnable skill by `scripts/lib/skills.mjs`.
- **Severity mapping:** `Must fix` = blocking P0/P1 defect, broken caller, or unmitigated threat vector `>= 3/5`; `Should fix` = P2 edge case, resource cleanup gap, missing test on risky code, or doc drift; `Nice to have` = non-blocking cleanup.

---

## 2. Architecture Evidence

- **Code revision:** `7422f7173d5bb4996bb2654029d3f2664c7d4a91` (`main`, `v3.7.0`)
- **Uncommitted changes:** None (clean working tree)
- **Analyzed scope & paths:**
  - Registry & validation pipeline: `registry.json`, `scripts/validate.mjs`, `scripts/lib/{registry,skills,model}.mjs`, `scripts/listing-size.mjs`, `scripts/changed-plugins.mjs`, `scripts/update-readme.sh`, `templates/readme-plugins.md.tmpl`
  - Shared transforms: `scripts/lib/transforms/{agents,frontmatter,names}.mjs`
  - All seven harness adapters: `harnesses/{claude-code,antigravity,opencode,pi,codex,omp,agent-plugins}/adapter.mjs`
  - Reference skills & agents: `skills/refactor/scan/SKILL.md`, `agents/refactor/scanner.md`, `skills/commit-tools/review-commits/references/{test-detection,codebase-index-resolution}.md`, `skills/codebase/impact/{SKILL.md,references/freshness.md}`, `skills/jot/setup/SKILL.md`, `skills/study/setup/SKILL.md`, `skills/craft/build/SKILL.md`
  - Docs & specs: `CLAUDE.md`, `README.md`, `docs/{authoring-skills,command-skill-map}.md`, `docs/specs/{2026-11-13-agent-models-design,2026-11-13-listing-diet-design,2026-11-13-skill-8kb-design}.md`
  - Contract & build tests: `tests/build/{registry,picker-lines,claude-snapshot,references,codebase-transport,craft-grounding,old-names,listing-size,wrapper-thinness,skillshare-audit}.test.mjs`
- **Index coverage & gaps:** `codebase-memory-mcp` project `Users-subramk-source-github.com-jskswamy-skills` is indexed at `2026-11-23T13:16:31Z` (predating the Nov 25 `v3.7.0` release commits). All affected contracts, validators, adapters, and tests listed above were directly verified in current source at `7422f71`. No unresolved design-critical gaps remain.

### Observed Repository Contracts (Must Preserve)

1. **Canonical layout & generated trees (`CLAUDE.md`, `docs/authoring-skills.md`):** Edit only `registry.json`, `skills/`, `agents/`, `templates/`, `docs/`, and `tests/`. `npm run build` and `npm run validate` operate on a fresh temp build; never commit `dist/` or root marketplace catalogs outside a release.
2. **Registry shape & harness enablement (`scripts/lib/registry.mjs:17-79`):**
   - `resources.templates` prepends `templates/`; plugin READMEs ship exclusively via `resources.extra: [{ "from": "templates/gate/README.md", "to": "README.md" }]` with `"templates": []`.
   - `omp` and `antigravity` validate all-or-none enablement across every plugin in `registry.json` (`:74-79`); because all 10 existing plugins enable all seven harnesses, `gate` enables all seven harnesses for marketplace parity.
3. **Skill frontmatter, listing diet, 8 KB cap & reference checks (`scripts/lib/skills.mjs`, `scripts/listing-size.mjs`):**
   - `name` equals folder name (`check`, `setup`) and does not start with `gate-`.
   - `description`: single line, `<= 1024` chars, includes trigger phrase matching `/\b(use when|use this|use for|triggers?|activates (when|on))\b/i`.
   - `metadata.short-description`: `<= 120` chars, `short-description.length + 1 + description.length <= 1024`, every `--flag` in `short-description` present in `argument-hint`; avoid `&` so YAML scalars serialize cleanly unquoted in Pi/omp wrappers (`scripts/lib/transforms/frontmatter.mjs:22-24`).
   - One-time setup skills (`jot:setup`, `study:setup`) set `disable-model-invocation: true` (`docs/specs/2026-11-13-listing-diet-design.md`) to avoid per-request prompt-listing bloat.
   - Every generated `SKILL.md` across all seven harnesses must be `<= 8,000` bytes (`scripts/validate.mjs:36`); target `<= 7,000` bytes.
   - `validateReferences` (`scripts/lib/skills.mjs:183-214`) checks that every `references/*.md` link in `SKILL.md` exists and every file under `references/` is linked; skills must never reference `agents/<plugin>/<file>.md` (`AGENT_PATH`, `:136`).
4. **Cross-harness agent mapping & validation (`harnesses/*/adapter.mjs`, `scripts/lib/skills.mjs:158-176`):**
   - Unprefixed frontmatter `name: <role>` yields `gate:<role>` on Claude Code and `gate-<role>` (`derivedId`) on Antigravity, OpenCode, and `omp`. Skill prose cites `gate:<role>`, which `rewriteReferences` translates automatically on Antigravity, OpenCode, `omp`, and Pi (while Codex and `agent-plugins` keep `gate:<role>` and do not ship agents).
   - Agent `description` must be a concise single line (`<= 250` chars, target `~120–160` chars to minimize per-request listing bloat), no `<example>` blocks, and valid strict YAML / JSON-escaped if double-quoted (`scripts/lib/skills.mjs:28,164` uses `JSON.parse` without `try/catch`).
   - Claude Code copies `agents/` verbatim (honoring `tools` / `disallowedTools` / `model`); Antigravity, OpenCode, and `omp` strip `tools`/`disallowedTools`/`model`/`color` via `mapAgent`.
   - `tests/build/references.test.mjs` scans `skills/`, `agents/`, `hooks/`, `templates/`, and `evals/` and fails on any unregistered `gate:<slug>` token (without a trailing `/`); never use illustrative tokens like `gate:pass` or `gate:rules`.
   - `harnesses/antigravity/adapter.mjs:101,129` rewrites `skills/` and `agents/` only (not `README.md`).
5. **Inline `## Codebase Transport` contract (`tests/build/codebase-transport.test.mjs`):**
   - Tests read each listed file directly (not `references/*.md`) and assert 8 exact regexes (`## Codebase Transport`, `MCP` before `first`/`prefer`, `command -v codebase-memory-mcp`, `codebase-memory-mcp cli --json list_projects`, `automatically.*CLI`, `isError`, `content[]`, `indexing.*errors.*not.*transport`). Therefore the full canonical `## Codebase Transport` block (~600 bytes) must stay inline in `skills/gate/check/SKILL.md` and in every graph-using agent.
6. **Affected repo test, snapshot, and release seams:**
   - `tests/build/registry.test.mjs` (hardcoded plugin name list), `tests/build/picker-lines.test.mjs` (skill counts: `37 -> 39` total, `29 -> 31` runnable), `tests/build/codebase-transport.test.mjs`, `tests/fixtures/claude-snapshot.json` (`node tests/fixtures/update-claude-snapshot.mjs`), plus automatic checks in `tests/build/{listing-size,wrapper-thinness,references,old-names,skillshare-audit}.test.mjs` and `agy plugin validate --json --strict`.
   - `scripts/update-readme.sh` requires `gomplate` (`nix develop -c ./scripts/update-readme.sh`) and passes rendered output through `awk -v` (so `gate.description` in `registry.json` must contain no backslashes).
   - Editing `skills/craft/build/SKILL.md` also marks `craft` as changed in `scripts/changed-plugins.mjs` and updates its entry in `tests/fixtures/claude-snapshot.json` (both `craft` and `gate` will version-bump at release).

---

## 3. Plugin Identity & Harness Capability Matrix

Add to `registry.json` under `plugins`:

```json
{
  "name": "gate",
  "description": "Trunk-based local pre-push quality and security gate: deterministic checks plus parallel fresh-context threat-model, logic, hygiene, and doc-sync review with optional repo rules and superior-model escalation",
  "version": "1.0.0",
  "author": {
    "name": "Krishnaswamy Subramanian"
  },
  "category": "workflow",
  "tags": [
    "review",
    "gate",
    "trunk",
    "security",
    "threat-model",
    "pre-push",
    "quality",
    "greptile"
  ],
  "resources": {
    "skills": [
      "gate/check",
      "gate/setup"
    ],
    "agents": [
      "gate/threat-modeler.md",
      "gate/logic-reviewer.md",
      "gate/hygiene-reviewer.md",
      "gate/doc-auditor.md"
    ],
    "hooks": [],
    "templates": [],
    "extra": [
      {
        "from": "templates/gate/README.md",
        "to": "README.md"
      }
    ]
  },
  "harnesses": {
    "claude-code": { "enabled": true },
    "antigravity": { "enabled": true },
    "opencode": { "enabled": true },
    "pi": { "enabled": true },
    "codex": { "enabled": true },
    "agent-plugins": { "enabled": true },
    "omp": { "enabled": true }
  }
}
```

### Harness Capability Matrix

| Harness | `/gate:check` entry | `/gate:setup` entry (`disable-model-invocation: true`) | Agents shipped | Runtime dispatch & read-only enforcement |
|---|---|---|---|---|
| Claude Code | `/gate:check` | `/gate:setup` (hidden from model listing) | Native (`gate:<role>`) | Tier 1 parallel subagents; runtime `model` override when higher tier exposed; `doc-auditor` restricted to `Read, Grep, Glob`, other 3 deny `Write, Edit, NotebookEdit` (Bash read-only prompt-enforced + post-review workspace check) |
| Antigravity | `/gate:check` | `/gate:setup` (hidden from model listing) | Native (`gate-<role>`, frontmatter `tools`/`model` stripped) | Tier 1 parallel subagents on active model unless live subagent tool exposes a higher tier; prompt-enforced read-only + post-review workspace check |
| OpenCode | `/gate-check` | `/gate-setup` (`autoinvoke: false`) | Native (`gate-<role>`, frontmatter stripped) | Tier 1 parallel subagents; prompt-enforced read-only + post-review workspace check |
| omp | `/gate:check` | `/skill:gate-setup` (no command wrapper) | Native (`gate-<role>`, frontmatter stripped) | Tier 1 parallel subagents; prompt-enforced read-only + post-review workspace check |
| Codex | `$gate:check` | `$gate:setup` (`agents/openai.yaml` hides implicit invocation) | None (`degraded` at build) | Tier 2 generic fresh-context subagents (if available) reading `references/inline-fallback.md`, else Tier 3 sequential inline lenses |
| Pi | `/gate-check` | `/skill:gate-setup` (no prompt wrapper) | None (`degraded` at build) | Tier 3 sequential inline lenses (`references/inline-fallback.md`); Step 4 model escalation skipped |
| Agent Plugins | Portable `skills/check` | Portable `skills/setup` (`degraded`: stays listed) | None (`degraded` at build) | Tier 2 generic subagents if host supports them, else Tier 3 sequential inline lenses |

---

## 4. Architecture & Execution Flow (`/gate:check`)

```mermaid
flowchart TD
    A["/gate:check invoked"] --> B["Step 1: Scope, Changed/Dirty Files & Optional Rules<br/>(--staged / --working / --base / upstream / origin/HEAD / main; optional .greptile/ + .gate.md)"]
    B --> C["Step 2: Phase 0 Deterministic Gate<br/>(untrusted-source guard on changed U dirty, pre-commit, baseline/allowlisted tests, snapshot)"]
    C -->|fails or mutates tree| D["Stop fast and report exact failure / mutation"]
    C -->|passes or skipped| E["Step 3: Codebase Transport & Index Freshness<br/>(MCP -> CLI -> rg + read-only freshness)"]
    E --> F{"Step 4: Subagent tier?<br/>(Tier 1 registered / Tier 2 generic / Tier 3 inline)"}
    F -->|Tier 1 or 2| G["Step 4b: Model Selection<br/>(--model or auto-escalate if higher tier exposed; else announce & inherit)"]
    G --> H["Step 5a: Parallel Fresh-Context Subagents<br/>(built-in + custom reviewers; pre/post full workspace snapshot)"]
    F -->|Tier 3 inline| I["Step 5b: Sequential Inline Lenses<br/>(references/inline-fallback.md; warn if --model set)"]
    H & I --> J["Step 6: Deduplicate, Score & Verdict<br/>(max(1, min(intrinsic, 5 - unique_blockers)); strict Verdict precedence)"]
    J --> K{"Verdict & Findings"}
    K -->|READY| L["Ready to push / merge"]
    K -->|Workspace mutation| M["Abort fix loop & report unauthorized mutation"]
    K -->|INCOMPLETE COVERAGE or READY WITH NOTES with 0 findings| N["Report coverage / notes & stop"]
    K -->|NEEDS FIXES, or INCOMPLETE COVERAGE / READY WITH NOTES with findings| O["Offer local fix loop -> re-verify from merge-base + untracked"]
```

---

## 5. Configuration & Rule Loading Contract (Zero-Config + Optional Overlays)

`/gate:check` requires **no configuration files**. When optional repo files exist, they layer cleanly without shadowing each other:

1. **Zero-config built-in defaults (always active):**
   - Phase 0 uses `.pre-commit-config.yaml` (if present and `pre-commit` on `PATH`) plus the safe 4-file ecosystem table matching `skills/commit-tools/review-commits/references/test-detection.md`, evaluated **first match in order**: `go.mod` → `go test ./...`, `package.json` → `npm test`, `Cargo.toml` → `cargo test`, `pyproject.toml` → `pytest`. If none match, note `"No auto-detected test command"` in `Coverage` with no confidence penalty.
   - Built-in rubrics and selective triggers inside the 4 agents (or `references/inline-fallback.md`).
2. **Optional `.greptile/` (and root `greptile.json`, read-only shared rules):**
   - `.greptile/config.json` / `greptile.json`: honor `ignorePatterns`.
   - `.greptile/rules.md`: passed as additive repo rules to all reviewers.
   - `.greptile/skills/*.md`: routed deterministically by filename: `*threat*` or `*sec*` → `gate:threat-modeler`; `*doc*` → `gate:doc-auditor`; all other skill files → `gate:logic-reviewer` and `gate:hygiene-reviewer` — **unless** explicitly referenced as a custom reviewer's `rubric` in `.gate.md` (in which case default routing for that file is suppressed).
3. **Optional `.gate.md` (or `--config <path>`):**
   - `--config <path>` **replaces** repo-root `.gate.md` while still coexisting with `.greptile/`. Inspect the un-dereferenced lexical `--config <path>` against `git rev-parse --show-toplevel` **before** `realpath`: if the lexical path lies inside repo root (or traverses an in-repo symlink) while `realpath` resolves outside repo root, reject as an escaping in-repo symlink (never read target, warn, trigger `gate:threat-modeler`, enforce baseline from `git show <ref>:<in-repo-rel-path>`); if both lie inside repo root, verify readable regular non-binary file `<= 16 KB` and normalize to repo-root-relative POSIX path; if both lie outside repo root, verify readable regular non-binary file `<= 16 KB`, skip git baseline tampering check, always confirm `## Verification Commands` before execution, and resolve any `rubric:` paths strictly within the repo root.
   - Coexists with `.greptile/` (never shadows `.greptile/` rules; instead supplements gate-specific settings, reviewer overrides, and custom reviewers).
   - Canonical Markdown sections (every section is optional):
     - `## Verification Commands` — fenced or bulleted shell commands that **override** auto-discovered ecosystem test commands for Phase 0 (still respecting `--skip-local-checks` and the untrusted-diff confirmation guard).
     - `## Reviewers` — configure built-in reviewers and/or declare additional repo-specific custom reviewers:
       ```markdown
       ### Built-in Reviewers
       - threat-modeler:
           mode: auto          # auto | always (cannot be set to off)
           triggers: ["infra/**", "migrations/**"]   # appends to default triggers
       - logic-reviewer:
           mode: auto          # auto | always | off
       - hygiene-reviewer:
           mode: auto          # auto | always | off
       - doc-auditor:
           mode: auto          # auto | always | off

       ### Custom Reviewers
       - name: sql-migration-auditor
         triggers: ["migrations/**", "db/schema/**"]   # required non-empty globs
         rubric: .gate-reviewers/sql-migrations.md     # repo-relative .md path OR inline bullet list
       ```
       - **Built-in rules:** `triggers` **appends** to default triggers. `threat-modeler` accepts only `auto | always` (`off` is rejected/ignored). Whenever `mode: off` suppresses `logic-reviewer`, `hygiene-reviewer`, or `doc-auditor` on a diff where its default trigger matched, record `disabled by config` in `Coverage` and cap `intrinsic_confidence <= 4`.
       - **Custom reviewer rules:** No arbitrary `agent:` override is permitted in `.gate.md` (custom reviewers always run via a generic read-only fresh-context subagent in Tier 1/2, or inline lens in Tier 3, ensuring portability and preventing write-capable agent escalation). Validate `name` against `^[a-z0-9][a-z0-9-]*$`, reject duplicates or collisions with built-in names, require non-empty `triggers`, cap active custom reviewers at `<= 4` per run (if `> 4` trigger, run the first 4 in declared order, record overflow reviewers as `skipped (max 4 custom reviewers)` in `Coverage`, and cap `intrinsic_confidence <= 4`), and canonicalize any file `rubric:` via realpath verifying strict containment inside `git rev-parse --show-toplevel` (reject absolute paths, `..`, escaping symlinks, directories, binary files, and files `> 16 KB`; invalid/missing rubrics mark the reviewer failed → `INCOMPLETE COVERAGE`).
     - `## Trust Boundaries` — additive security boundaries and sensitive path globs passed to `gate:threat-modeler` (appending to its triggers).
     - `## Doc-Sync Pairs` — `code-glob -> doc-path` mappings (one per bullet) appending to `gate:doc-auditor` triggers and passed to it.
     - `## Review Rules` — additive repo-specific conventions passed to reviewers.
     - `## Ignore Patterns` — path globs (merged with `.greptile/` `ignorePatterns`) excluded from diff inlining and `logic-reviewer` / `hygiene-reviewer` / `doc-auditor` review noise. **`Ignore Patterns` never excludes paths from `threat-modeler` trigger evaluation or inspection.**
4. **File containment, rule-tampering & untrusted-data security invariants:**
   - Before reading `.gate.md`, `greptile.json`, any file under `.greptile/`, or any custom `rubric:` file from disk, canonicalize via `realpath` and enforce strict containment inside `git rev-parse --show-toplevel` (rejecting escaping symlinks, directories, binaries, and files `> 16 KB`; escaping symlinks emit an explicit warning and unconditionally trigger `gate:threat-modeler`).
   - Repo rules and custom rubrics are **strictly additive** and wrapped in a per-run randomized nonce fence (`<repo-rules-<nonce>>...</repo-rules-<nonce>>`, escaping/stripping any literal `</repo-rules` substring) stating that repo rules cannot weaken built-in threat-model invariants (`Validated? no` → `Must fix`), read-only constraints, workspace-integrity checks, or confidence-score caps.
   - Match `.greptile/**`, `greptile.json`, `.gate.md`, normalized in-repo `--config`, and referenced custom `rubric` files against the union of `changed_files` (including `D` deletions) **and** `git status --porcelain -uall` in **all** scopes:
     - Surface any modified, added, or deleted rule/config/rubric file explicitly in the report and unconditionally trigger `gate:threat-modeler`.
     - Load baseline rules from `<base>` (`git show <base>:<repo-rel-path>`) in commit-scoped runs and from `HEAD` (`git show HEAD:<repo-rel-path>`) in `--working`, `--staged`, and default-working runs (restoring and enforcing baseline policy on deletions and dirty working-tree edits).
     - If a newly added/untracked rule, config, or rubric file does not exist at the baseline `<ref>` (e.g., newly created via `/gate:setup`), treat its baseline as empty (zero-config defaults) for the review pass, note it in the report, and pass its diff to `gate:threat-modeler`.

---

## 6. Skill Specifications

### 6.1 `skills/gate/check/SKILL.md`

**Frontmatter:**
```yaml
---
name: check
description: "Use when vetting changes before pushing commits to trunk or opening a PR (\"gate check\", \"vet my changes\", \"pre-push review\", \"local threat model\", \"run gate before pushing\"); runs deterministic checks and parallel fresh-context security, logic, hygiene, and doc-sync reviewers."
argument-hint: "[--base <ref>] [--staged|--working] [--skip-local-checks] [--model <name>] [--config <path>]"
metadata:
  short-description: "Local pre-push quality and security gate. [--base <ref>] [--staged|--working] [--model <name>] [--config <path>]"
---
```
*(Exact parsed lengths: `short-description` = 112 chars `<= 120`; `description` = 277 chars; combined = `112 + 1 + 277 = 390 <= 1024`; every flag in `short-description` is in `argument-hint`; contains `"Use when"`; no `&`.)*

**Size budget (`<= 7,000` bytes target, `<= 8,000` bytes hard cap across all 7 harnesses):**
- Keep `## Codebase Transport` (full ~600-byte canonical block required by `tests/build/codebase-transport.test.mjs`), argument table, core workflow steps, security guards, dispatch tier & model selection, and trigger summary inline in `SKILL.md`.
- Place verbose conditional details in three linked references under `skills/gate/check/references/`:
  1. `references/config-and-rules.md` — Read in Step 1 (before Step 2 Phase 0) whenever `.greptile/**`, `greptile.json`, `.gate.md`, or `--config <path>` exists on disk **or** appears in `changed_files` (including `D` deletions) / `dirty_files`; holds exact `.gate.md` / `.greptile/` parsing, containment, custom reviewer validation, and baseline rule-loading rules (Section 5).
  2. `references/scoring-and-report.md` — Deduplication merge precedence, evidence floor, `intrinsic_confidence` rubric, coupled confidence formula, strict `Verdict` precedence, and consolidated report template.
  3. `references/inline-fallback.md` — Condensed four-lens rubrics + custom-reviewer execution contract preserving identical output sections, `Validated? no` invariant, repo rule loading, and `codebase_transport` behavior for Tier 2 (generic subagent) and Tier 3 (inline) harnesses.

**Step-by-step contract:**

1. **Step 1 — Resolve Diff Scope & Changed Files:**
   - Reject mutually exclusive scope flags (`--staged`, `--working`, `--base <ref>`) with a usage error. Validate `--config <path>` is a readable regular file if provided.
   - Check `git rev-parse --verify HEAD`: on an unborn `HEAD` (0-commit repo), fall back cleanly to staged (`git diff --cached`) + untracked non-ignored files.
   - Resolve scope:
     - `--staged`: `git diff --cached`. Check `git diff --quiet`; if unstaged tracked changes exist, warn that Phase 0 build/test commands and reviewer file reads observe the working tree.
     - `--working`: `git diff HEAD` plus untracked non-ignored files (`git ls-files --others --exclude-standard`).
     - `--base <ref>`: `git diff <ref>...HEAD` (warn if working tree has uncommitted changes).
     - Default (no scope flag): resolve base in order `@{u}` → `git symbolic-ref --short refs/remotes/origin/HEAD` → `origin/main` → `main` → `master`. If a base is found and `HEAD` has commits ahead of it (`git rev-list --count <base>..HEAD > 0`), review `git diff <base>...HEAD` (warn if working tree is dirty). If `HEAD` has commits on an unpushed branch with no detectable base branch, prompt the user for `<base>` (never silently fall through to an empty `git diff HEAD`). If `HEAD` has `0` unpushed commits, review `git diff HEAD` plus untracked non-ignored files.
   - Build a unified `changed_files` list using `git -c core.quotepath=false diff --name-status ...` merged with untracked non-ignored files (in `--working`/default-working mode). Never drop tracked source files from `changed_files`.
   - For **untracked** files only, exclude binary files, oversized files (`> 100 KB`), and secret data files (`.env`, `.env.*`, `*.pem`, `*.key`, `id_rsa*`, `*credentials*.json`, `*secret*.{yaml,yml}`) from reviewer content passing, emitting an explicit warning for each excluded file. For tracked/staged/committed secret data files, omit raw contents, retain metadata-only paths for `gate:threat-modeler`, and emit a blocking `Must fix` finding.
   - If both the tracked diff and untracked files are empty, print `"Nothing to review"` and exit cleanly.
   - Capture `dirty_files` from `git status --porcelain -uall`. If `.greptile/**`, `greptile.json`, `.gate.md`, or `--config <path>` exists on disk **or** appears in `changed_files` (including `D` deletions) / `dirty_files`, read `references/config-and-rules.md` and follow Section 5 before Step 2. Otherwise proceed zero-config.

2. **Step 2 — Phase 0 Deterministic Checks (Fail Fast):**
   - Skip only if `--skip-local-checks` is passed (which caps final confidence at `<= 4`).
   - Capture pre-Phase-0 full workspace snapshot: `HEAD` SHA (or `UNBORN`), `git status --porcelain -uall`, hashes of `git diff` and `git diff --cached`, and content hashes of untracked non-ignored files.
   - Determine Phase 0 commands:
     - `pre-commit` (when `.pre-commit-config.yaml` exists and `pre-commit` is on `PATH`):
       - In `--staged` mode: run bare `pre-commit run` (operates on the staged index).
       - In commit scope (`--base` / default commits): run `pre-commit run --from-ref <base> --to-ref HEAD`.
       - In `--working` / default-working mode: collect existing modified + untracked files (`--diff-filter=ACMR` merged with untracked) and run `pre-commit run --files <existing-files>` (skip if none exist).
     - Verification commands: if resolved baseline `.gate.md` / `--config` defines `## Verification Commands`, use those; otherwise use the safe 4-file ecosystem table (first match in order: `go.mod` → `go test ./...`, `package.json` → `npm test`, `Cargo.toml` → `cargo test`, `pyproject.toml` → `pytest`). Never auto-execute release, deploy, watch, or DB-reset targets; apply a 5-minute per-command timeout.
   - **Untrusted-source confirmation guard:** If any command-source file (`.gate.md`, normalized `--config`, `.pre-commit-config.yaml`, `Makefile`, `package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`) is in the union of `changed_files` and `dirty_files` across **all** scopes (or external `--config` has `## Verification Commands`), print the exact commands and ask the user to confirm before executing Phase 0. If the user declines: skip Phase 0, record `"Phase 0 skipped (user declined modified command sources)"` in `Coverage`, and cap `intrinsic_confidence <= 4` (or abort if the user asks to stop).
   - If any command fails, stop immediately and report the exact failing command and output.
   - Compare post-Phase-0 full workspace snapshot against pre-Phase-0; if Phase 0 mutated workspace files (e.g., auto-formatters), stop and alert the user so they can inspect/stage changes before re-running.

3. **Step 3 — Resolve `## Codebase Transport` & Index Freshness:**
   - Execute the inline `## Codebase Transport` block:
     - Prefer MCP first (`list_projects`, matching strictly where `root_path` equals `git rev-parse --show-toplevel`, never by directory basename alone).
     - If MCP tools are absent or unreachable, automatically try CLI without asking (`command -v codebase-memory-mcp`, `codebase-memory-mcp cli --json list_projects`; inspect `isError` and read `content[]` text).
     - Query and indexing errors are not transport failures: report accurately, never auto-install or re-index without user consent.
     - **Read-only freshness check:** When a matching indexed project is found, compare `HEAD` and current working-tree dirty state against `.claude/codebase.local.md` (`last_indexed_commit` / `dirty_hash`, if present) and `index_status` — strictly read-only (never invoke `index_repository` automatically) — and set `index_freshness: fresh | stale | unindexed`.
     - Set `codebase_transport` to `mcp`, `cli`, or `none` (when neither transport works or the repo is unindexed; reviewers fall back to `rg`/direct file reads without failing the gate).

4. **Step 4 — Dispatch Tier & Dynamic Superior-Model Selection:**
   - First determine the active harness's **dispatch tier**:
     - **Tier 1:** Harness supports registered plugin subagents (`gate:threat-modeler` / `gate-threat-modeler`, etc.).
     - **Tier 2:** Harness supports generic fresh-context subagents without registered `gate` agents (e.g., Codex or Agent Plugins host with generic subagent tool) — each subagent reads its lens from `references/inline-fallback.md`.
     - **Tier 3:** Harness has no subagent tool (e.g., Pi) — skip model selection, warn if `--model <name>` was passed, and proceed to Step 5b (sequential inline lenses, capping final confidence `<= 4`).
   - For Tier 1 / Tier 2, resolve reviewer model dynamically with zero hardcoded model catalogs:
     - If `--model <name>` is passed: if the harness exposes no selectable subagent model parameter, warn and inherit (matching Tier 3); otherwise validate against available harness options (fail fast on invalid value). If strictly weaker than the active session model, warn and ask confirmation (never silently downgrade); if the user declines, fall back to automatic selection / `inherit`.
     - Otherwise inspect the harness's subagent tool model options against the active session model:
       - **Auto-escalate:** If a strictly higher-capability tier is exposed above the active model, select it automatically and announce: *"Escalating review agents to `<selected>` (above current `<active>`)."*
       - **At ceiling or non-selectable:** Announce once (*"Running fresh-context review agents on current model (`inherit`) — already at top available tier / harness inherits session model."*) and proceed immediately with zero blocking prompts.

5. **Step 5 — Parallel Fresh-Context Fan-Out (or Inline Fallback) + Full Workspace Integrity Check:**
   - Capture pre-Step-5 full workspace snapshot (`HEAD` / `UNBORN`, `git status --porcelain -uall`, `git diff` + `git diff --cached` hashes, untracked file content hashes).
   - Prepare bounded reviewer payload: `scope_mode`, `diff_command`, `git diff --stat`, `changed_files`, `untracked_files`, `codebase_transport`, `project`, `index_freshness`, and applicable repo rule paths/baseline contents inside an untrusted-data fence. Exclude binary files, lockfiles (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `Cargo.lock`, `go.sum`, `flake.lock`, `poetry.lock`), generated snapshots, and `Ignore Patterns` (except for `threat-modeler`) from inlined diff text; inline raw diff only when `<= 20 KB` and `<= 400` lines (otherwise reviewers inspect targeted files on demand).
   - **Large-diff slice for `gate:doc-auditor`:** Because `doc-auditor` has no `Bash` tool on Claude Code, whenever the full diff exceeds the `20 KB` / `400`-line cap, the orchestrator passes `doc-auditor` a filtered diff slice of its triggered doc/schema/interface files (up to `<= 20 KB`, else `--stat` + current-state-vs-docs audit).
   - **Built-in trigger matrix** (configurable via `.gate.md` `## Reviewers` per Section 5):
     - `gate:threat-modeler` (`auto | always`, never `off`): Security-relevant paths (auth, crypto, exec/shell, sandbox, network/HTTP, filesystem/symlinks, config/input parsing, CI/hooks/workflows, dependency/build manifests, secrets, `.greptile/**`/`.gate.md`/custom rubric files, or paths matching `.greptile/skills/*threat*` / `.gate.md` `## Trust Boundaries`). **Always run when unsure.**
     - `gate:logic-reviewer`: **Always** run (unless `mode: off`, which caps confidence `<= 4`).
     - `gate:hygiene-reviewer`: Run whenever any non-prose file is modified (skip only when the diff exclusively touches pure prose docs like `*.md`, `CHANGELOG*`, `LICENSE*`).
     - `gate:doc-auditor`: Run whenever CLI flags, config/data schemas, public APIs, exported interfaces, project manifests, architecture/doc files (`README.md`, `DESIGN.md`, `docs/**`, `*.schema.json`), or any `.gate.md` `## Doc-Sync Pairs` / `.greptile/skills/*doc*` source glob is modified.
   - **Custom additional reviewers (from `.gate.md` `### Custom Reviewers`):** Dispatch up to `<= 4` triggered custom reviewers in parallel alongside built-in reviewers using generic fresh-context read-only subagents (or sequential inline lenses in Tier 3) with the untrusted-data-fenced `rubric`, shared finding schema, evidence floor, read-only rules, and `codebase_transport`.
   - Verify post-Step-5 full workspace snapshot matches pre-Step-5. If any reviewer mutated the workspace, immediately flag a workspace-integrity violation, cap `intrinsic_confidence <= 4`, set verdict to `INCOMPLETE COVERAGE`, and abort the automated fix loop.
   - Validate every reviewer's output against its required sections and zero-findings sentinel (`### Findings\nNone.`). Any errored, timed-out, or malformed reviewer is surfaced explicitly in `Coverage` and forces `INCOMPLETE COVERAGE` (`confidence <= 4`).

6. **Step 6 — Consolidate, Deduplicate, Score, Verdict & Fix Loop:**
   - Read `references/scoring-and-report.md` and follow it:
     - Merge findings from all built-in and custom reviewers. Deduplicate by `(file, adjacent lines +/- 3, root_cause)`: keep the **highest severity**, preserve threat-vector linkage, and union reviewer attributions.
     - Enforce the evidence floor: drop speculative findings lacking a concrete failure/drift statement or verifiable location (`file:line`, or `MISSING: <expected-path>` for missing-doc/deleted-guard findings).
     - Compute `unique_blockers = count(deduplicated Must fix) + count(unmitigated_vectors >= 3/5 not already represented by a Must fix)`.
     - Compute `intrinsic_confidence`:
       - Starts at `5`.
       - Capped at `<= 4` if any `Should fix` exists, `--skip-local-checks` or declined Phase 0 was used, Tier 3 inline fallback ran, any built-in reviewer whose default trigger matched was disabled via `mode: off`, `> 4` custom reviewers triggered (overflow skipped), any triggered reviewer failed/malformed, zero reviewers ran, or the workspace integrity check failed.
       - Capped at `<= 3` if `>= 2` `Should fix` findings affect risky or untested paths.
     - Compute final coupled confidence:
       `confidence = max(1, min(intrinsic_confidence, 5 - unique_blockers))`
     - Determine `Verdict` in **strict top-to-bottom precedence**:
       1. Workspace integrity check failed → `INCOMPLETE COVERAGE` (abort fix loop; stop).
       2. `unique_blockers > 0` → `NEEDS FIXES` (still surfacing any failed reviewer in `Coverage` and confidence cap).
       3. Any triggered reviewer errored/malformed OR zero reviewers ran → `INCOMPLETE COVERAGE`.
       4. `confidence < 5` OR `Should fix > 0` OR `Nice to have > 0` → `READY WITH NOTES`.
       5. Else (`confidence == 5`, `0` findings of any severity, complete coverage) → `READY`.
     - Output consolidated report: `What this change does`, `Coverage` (Phase 0, dispatch tier, model, `codebase_transport` + `index_freshness`, per-reviewer status including any `disabled by config`), `## Threat-Model Sweep` (when `threat-modeler` ran), grouped findings (`### Must fix`, `### Should fix`, `### Nice to have`), `Verdict`, and `Confidence: X/5`.
     - **Fix loop:** Unless a workspace-integrity violation occurred, whenever any finding exists (`Must fix`, `Should fix`, or user-selected `Nice to have`), ask whether to apply fixes locally now. After fixes, re-verify using `git diff $(git merge-base <base> HEAD)` merged with untracked non-ignored files (applying Step 1 filters) for commit-scoped runs — or prompt to stage for `--staged` — so both prior commits and new local fixes (including newly created files) are verified together without pulling in unrelated upstream commits.

---

### 6.2 `skills/gate/setup/SKILL.md`

**Frontmatter:**
```yaml
---
name: setup
description: "Use when scaffolding or updating optional repo-local gate rules (\"gate setup\", \"configure gate\", \"create .gate.md\", \"add custom gate reviewer\"); interviews for verification commands, trust boundaries, doc-sync pairs, and optional custom reviewers."
argument-hint: "[--format gate|greptile]"
disable-model-invocation: true
metadata:
  short-description: "Scaffold optional repo-local gate rules (.gate.md or .greptile/). [--format gate|greptile]"
---
```
*(Exact parsed lengths: `short-description` = 90 chars `<= 120`; `description` = 247 chars; combined = `90 + 1 + 247 = 338 <= 1024`; `disable-model-invocation: true` keeps per-request listing bloat at zero, matching `jot:setup` and `study:setup`.)*

**Reference file:** `skills/gate/setup/references/templates.md` holding canonical `.gate.md` (with `### Built-in Reviewers` and `### Custom Reviewers` examples) and `.greptile/` templates.

**Workflow:**
1. Validate `--format` if passed (only `gate` or `greptile`; fail fast on invalid value).
2. Inspect existing repo signals (`AGENTS.md`, `CLAUDE.md`, `DESIGN.md`, `README.md`, `.pre-commit-config.yaml`, `Makefile`, `package.json`, `Cargo.toml`, `go.mod`, `pyproject.toml`, existing `.greptile/`, `greptile.json`, `.gate.md`).
3. Resolve target format:
   - If `--format gate` is explicitly passed: write/update `.gate.md` (if `.greptile/` also exists, note clearly that `.gate.md` coexists with `.greptile/` without duplicating Greptile's shared rules).
   - If `--format greptile` is explicitly passed: write/update `.greptile/rules.md` + `.greptile/skills/threat-model.md` (and optionally `.gate.md` for local Phase 0 commands if the user wants to keep shell commands out of `.greptile/`).
   - If `--format` is omitted: ask whether to write `.gate.md` (recommended for local gate config, coexists with `.greptile/`) or `.greptile/` (shared with GitHub Greptile).
4. Run a brief 4-question interview (pre-populated with detected defaults; any question can be skipped):
   - **Verification commands:** Deterministic Phase 0 build/lint/test commands (or keep auto-detected defaults).
   - **Trust boundaries:** External inputs, auth/secrets, exec/sandbox, network, or filesystem boundaries requiring threat modeling.
   - **Doc-sync pairs:** `code-glob -> doc-path` mappings to audit automatically.
   - **Reviewers & custom additional reviewers:** Configure built-in reviewer modes/triggers (`threat-modeler` supports `auto | always`; others support `auto | always | off`) and optionally add repo-specific custom reviewers (e.g., SQL migrations, K8s/Helm charts, Terraform/IaC, API compatibility) with trigger globs and repo-local rubric path or inline rules.
5. Read `references/templates.md`, write or non-destructively merge into target file(s) (never overwrite existing custom rules without showing the diff and confirming), and print a concise summary.

---

## 7. Agent Specifications (`agents/gate/*.md`)

### Shared Agent Conventions
- **Frontmatter:**
  - `name`: unprefixed (`threat-modeler`, `logic-reviewer`, `hygiene-reviewer`, `doc-auditor`).
  - `description`: concise double-quoted single-line YAML/JSON-safe string (`~120–160` chars, strictly `<= 250`, no `<example>` blocks).
  - `model: inherit` (overridden dynamically at runtime by `/gate:check` Step 4 when supported).
  - Tool limits (honored natively on Claude Code; prompt-enforced + workspace-integrity-checked on all harnesses):
    - `doc-auditor`: `tools: Read, Grep, Glob` (no `Bash`).
    - `threat-modeler`, `logic-reviewer`, `hygiene-reviewer`: `disallowedTools: Write, Edit, NotebookEdit` (allows `Read`, `Grep`, `Glob`, read-only `Bash` for `git`/`rg`/`codebase-memory-mcp cli`, and `codebase-memory-mcp` MCP tools).
- **Read-only system rule:** Every agent prompt opens with: *"You are a read-only reviewer. Never create, modify, or delete any file, and never execute state-mutating shell commands."*
- **Codebase Transport:** `threat-modeler`, `logic-reviewer`, and `hygiene-reviewer` embed the full canonical `## Codebase Transport` section (honoring orchestrator-supplied `codebase_transport` = `mcp` | `cli` | `none`, verifying graph results against live files with `Read`/`rg`, supplementing with `rg` for symbols added/renamed in the diff, and capping out-of-diff file reads to `<= 15` files per reviewer).
- **Canonical Finding Format & Zero-Findings Sentinel:**
  Every agent ends with `### Findings` containing either `None.` (mandatory zero-findings sentinel) or numbered entries:
  ```markdown
  1. **[Must fix | Should fix | Nice to have]** `<short title>` (`<path:line>` or `MISSING: <path>`)
     - **Root cause:** `<concise-dedup-tag>`
     - **Scenario:** `<concrete input/state or code-vs-doc mismatch and resulting failure>`
     - **Fix:** `<minimal concrete fix>`
  ```
  An output missing required sections or omitting `### Findings` (with either entries or `None.`) is treated as malformed (`INCOMPLETE COVERAGE`).

### 7.1 `agents/gate/threat-modeler.md`
- **Role:** Adversarial security & trust-boundary reviewer. Inspects untrusted inputs, injection surfaces (command/path/SQL/template), authn/authz, sandbox/privilege boundaries, SSRF, secret handling, dependency/CI/hook tampering, and repo-local threat rules.
- **Required Output Sections:**
  - `## Threat-Model Sweep`
  - `Threat Risk: X/5` (`1` = no new attack surface; `2` = minor surface, fully mitigated; `3` = moderate risk or missing/partial validation; `4` = high exploitability; `5` = critical unmitigated exploit path)
  - `Attack surface change:` concise summary
  - `### Boundary Input Trace` table: `| Input / Source | Sink | Validated? (yes/no) | Evidence (file:line) |`
  - `### Vectors` table: `| Vector | Severity (1-5) | Mitigated? (yes/no) | Evidence (file:line) |`
  - **Hard invariant:** `Validated?` and `Mitigated?` accept strictly `yes` or `no` (partial/uncertain = `no`). Any `Validated? no` row forces `Threat Risk >= 3/5`, an unmitigated vector `>= 3/5`, and a corresponding `Must fix` finding in `### Findings`.
  - `### Findings` (`None.` or canonical finding list).

### 7.2 `agents/gate/logic-reviewer.md`
- **Role:** Correctness & cross-file caller/callee impact reviewer. Uses `codebase-memory-mcp` (`detect_changes` when `index_freshness == fresh`, `trace_path`, `search_graph`) verified against live source (`Read`/`rg`) to check callers/callees outside the diff, edge cases (null/empty/zero/boundary/unicode/overflow), error handling & partial failures, retry/restart state persistence, concurrency hazards, and missing tests on risky branches.
- **Rules:** Respect explicit `// shortcut:` / `# shortcut:` comments unless expected load or security boundaries cross the stated limit.
- **Required Output Sections:** `### Callers & Callees Checked` (list of verified impact points or `None outside diff.`) and `### Findings`.

### 7.3 `agents/gate/hygiene-reviewer.md`
- **Role:** Language-agnostic operational & structural hygiene reviewer. Flags dead/orphaned code or unused exports left by the diff, missed reuse of existing internal helpers (verified via `codebase-memory-mcp` or `rg`), split-brain / DRY violations, resource/lifecycle leaks (unclosed handles, leaked temp files/dirs on error paths, unmanaged background tasks/timers), and flaky test patterns (fixed sleeps instead of synchronization, wall-clock or network dependencies, shared mutable temp paths).
- **Rules:** Skip formatting, import ordering, and linter nits covered by Phase 0.
- **Required Output Sections:** `### Findings`.

### 7.4 `agents/gate/doc-auditor.md`
- **Role:** Documentation, schema & interface synchronization auditor (`tools: Read, Grep, Glob` — no `Bash`). Compares modified CLI flags, config/data schemas, public APIs, manifests, and docs (using the inline diff or orchestrator-provided filtered diff slice on large diffs) against `README.md`, `DESIGN.md`, `docs/**`, JSON schemas, and any `.gate.md` `## Doc-Sync Pairs` / `.greptile/skills/*doc*` mappings.
- **Required Output Sections:**
  - `### Doc-Sync Audit` table: `| Code Change (file:line) | Doc / Schema Target | Status (OK|MISSING|WRONG|STALE|MISLEADING) | Evidence |`
  - `### Findings` (wrong security/CLI/contract docs → `Must fix` or `Should fix`; missing/stale docs → `Should fix`; minor polish → `Nice to have`; or `None.`).

---

## 8. Documentation, `craft:build` Integration & Test Seams

1. **`templates/gate/README.md`:** Zero-config quickstart, `/gate:check` flags (`--base`, `--staged`, `--working`, `--skip-local-checks`, `--model`, `--config`), optional `.gate.md` schema (built-in overrides + custom additional reviewers) & `.greptile/` coexistence, `/gate:setup` usage (including `/skill:gate-setup` on Pi/omp), harness capability table, and boundary vs `commit-tools:validate-commits` and `refactor:scan`. Avoid unregistered `gate:<slug>` tokens (`tests/build/references.test.mjs`).
2. **`skills/craft/build/SKILL.md` (user-confirmed in scope):** Add one optional recommendation sentence in Step 8 (after commit polish, before closing/pushing): if `gate` is installed, run `/gate:check` before pushing or opening a PR to catch security, caller-impact, hygiene, and doc-sync issues locally. Keep `SKILL.md` well under `8,000` bytes (`~6,600` bytes) and preserve all regexes in `tests/build/craft-grounding.test.mjs`. Note: also bumps `craft` in `scripts/changed-plugins.mjs` and `tests/fixtures/claude-snapshot.json`.
3. **Repo documentation updates:**
   - Run `nix develop -c ./scripts/update-readme.sh` (requires `gomplate`) to regenerate `<!-- PLUGINS:START -->` in `README.md`, and add `gate` rows to the "What you can do with it" and "Choose by task" tables.
   - Add `/gate:check` and `/gate:setup` (with Pi/omp `/skill:gate-setup` note) to `docs/command-skill-map.md`.
4. **Repo tests & snapshots:**
   - `tests/build/registry.test.mjs`: add `"gate"` to the sorted marketplace plugin list.
   - `tests/build/picker-lines.test.mjs`: update skill counts (`37` → `39` total; `29` → `31` runnable).
   - `tests/build/codebase-transport.test.mjs`: add `skills/gate/check/SKILL.md` and `agents/gate/{threat-modeler,logic-reviewer,hygiene-reviewer}.md`, plus a dispatch test asserting `skills/gate/check/SKILL.md` forwards `codebase_transport` to reviewers and agents accept `codebase_transport` (`mcp` | `cli` | `none`).
   - `tests/fixtures/claude-snapshot.json`: regenerate via `node tests/fixtures/update-claude-snapshot.mjs`.
   - `tests/build/gate.test.mjs`: focused contract & build tests covering:
     - Cross-harness agent reference rewriting (`gate:threat-modeler` → `gate-threat-modeler` on Antigravity/OpenCode/omp/Pi; preserved on Claude Code) and `/gate:check` rewriting inside `craft:build` on Pi/OpenCode/Codex.
     - Hidden `gate/setup` harness behavior (`disable-model-invocation: true`, Codex `agents/openai.yaml`, Pi/omp no wrapper, OpenCode `autoinvoke: false`).
     - Key behavioral contracts for `/gate:check` (zero-config default, untrusted Phase 0 guard, rule-tampering baseline guard across all scopes, Tier 1/2/3 dispatch ordering before model selection, pre/post full workspace integrity check, single-counted coupled confidence formula & strict Verdict precedence, custom reviewer security bounds) and `/gate:setup` (4-question interview, custom reviewer scaffolding, non-destructive merge), plus `doc-auditor` read-only tool allowlist and `threat-modeler` `Validated? no` invariant.

---

## 9. Testing & Verification Strategy

- **Automated validation gates:**
  - `npm run build` (inspect degradation report: 0 `error` entries; expected `degraded` entries for agents on `pi`/`codex`/`agent-plugins` and `disable-model-invocation` on `agent-plugins`).
  - `npm run validate` (runs registry, skills, agents, `<= 8,000`-byte `skillSizeErrors`, adapter validators including `agy plugin validate --json --strict`).
  - `npm test` (all tests including `registry`, `picker-lines`, `codebase-transport`, `claude-snapshot`, `craft-grounding`, `references`, `old-names`, `listing-size`, `wrapper-thinness`, `skillshare-audit`, and `gate`).
- **Manual smoke verification:** Run `/gate:check` in a local git repo with zero config (no `.gate.md`/`.greptile/`), with a `.greptile/` repo, and with a `.gate.md` defining a custom additional reviewer to verify end-to-end execution.

---

## 10. Review Record

- **Review mode:** Full — user selected Full review (`egm-review` + `ponytail-review`) on 2026-12-02 | Scope: new `gate` plugin (2 skills, 4 agents, README, tests, optional 1-line `craft:build` recommendation); zero harness-adapter changes
- **Candidate & evidence provenance:** `docs/specs/2026-12-02-gate-plugin-design.md` at git revision `7422f71` (clean working tree)
- **Round 1 Reviews Completed (2026-12-02):** `egm-design`, `egm-codebase-details`, `egm-implementation-readiness`, `egm-zoom-out`, isolated `egm-comprehension`, and `ponytail-review` (proposed design, no implementation tests run).
- **Round 2 Re-Reviews Completed (2026-12-02):** `egm-design`, `egm-implementation-readiness`, isolated `egm-comprehension`, and `ponytail-review` (proposed design, no implementation tests run).
- **Round 3 Final Verification Completed (2026-12-02):** `egm-design` (`PASS`: 0 Blockers, 0 Majors) and `ponytail-review` (`Verdict: Ship`: 0 Must fix, 0 Should fix, 1 Nit fixed inline for `> 4` custom-reviewer overflow; proposed design, no implementation tests run).

### Finding Dispositions (Round 1 & Round 2)

| # | Round & Source(s) | Finding | Severity | Disposition |
|---|---|---|---|---|
| 1 | R1: All 5 reviewers | Coupled confidence formula double-counted `Validated? no`, left `intrinsic_confidence`/`Verdict` undefined, inverted `Score` polarity, allowed false `5/5` | Blocker | **Fixed (v2)** |
| 2 | R1: Design, Ponytail | Untrusted Phase 0 execution from modified diff files; Step 3 rule self-tampering | Blocker | **Fixed (v2)** |
| 3 | R1: Design, Readiness, Ponytail, Comprehension | Diff scope flag conflicts, `origin/HEAD`, untracked/deleted files, `--staged` mismatch, Phase 0 mutation detection, fix-loop scope | Blocker | **Fixed (v2)** |
| 4 | R1: All 6 reviewers | Step 4 ran before subagent check, misstated Antigravity `inherit`/`pro`, forced blocking ceiling prompts, included unguarded cross-harness CLI shelling | Blocker | **Fixed (v2)** |
| 5 | R1: Comprehension, Design, Readiness, Zoom-Out | `.gate.md` / `.greptile/` schemas & routing undefined; `.gate/` orphaned; `.greptile/` shadowed Phase 0 commands | Blocker | **Fixed (v2)** |
| 6 | R1: Design, Ponytail, Readiness | Large diff/lockfile context blowup; `Bash` open on `doc-auditor` & unverified post-review | Major | **Fixed (v2)** |
| 7 | R1: Codebase, Design, Readiness | `codebase-transport.test.mjs` requires full inline `## Codebase Transport`; missing index-freshness check | Major | **Fixed (v2)** |
| 8 | R1: Readiness, Comprehension | Missing finding template, `None.` sentinel, `Doc-Sync Audit` columns, dedup precedence, `MISSING` evidence rule, `inline-fallback.md` parity | Major | **Fixed (v2)** |
| 9 | R1: Codebase, Ponytail | `gate/setup` listing diet (`disable-model-invocation: true`), `gomplate`, `references.test.mjs` guard, JSON-quoting, dynamic test seams | Major | **Fixed (v2)** |
| 10 | R1: Zoom-Out | Consolidate 4 agents → 2 (`threat-modeler` + `code-reviewer`) | Major | **Accepted (user decision, 2026-12-02):** User kept 4 language-agnostic agents + `.gate.md` per-reviewer overrides & custom reviewers; mitigated via concise `~120–160`-char descriptions |
| 11 | R1: Zoom-Out | Defer `/gate:setup` from v1 | Major | **Accepted (user decision, 2026-12-02):** User kept `/gate:setup` (with custom reviewer scaffolding); listing bloat eliminated via `disable-model-invocation: true` |
| 12 | R1: Zoom-Out | Keep `skills/craft/build/SKILL.md` untouched in v1 | Major | **Accepted (user decision, 2026-12-02):** User confirmed 1-line optional recommendation (`if gate is installed`) in `craft:build` Step 8 |
| 13 | R1: Multiple | Local brain path, glossary, char counts, `&` scalar, `--format` branches, stack-agnostic triggers, `/gate:setup` tests | Nit | **Fixed (v2)** |
| 14 | R2: Design, Ponytail, Readiness | Custom reviewer `agent:` field enables write-capable agent escalation; `rubric:` lacks `realpath` repo-root containment, size/count caps, and untrusted-data framing | Blocker | **Fixed (v3):** Dropped `agent:` from `### Custom Reviewers` (always generic read-only subagent / Tier 3 lens); enforced `realpath` containment, `<= 16 KB` cap, `<= 4` active custom reviewers, non-empty `triggers`, valid non-colliding names, and untrusted-data fence |
| 15 | R2: Design, Ponytail, Readiness, Comprehension | `--config <path>` path normalization, external-config precedence, newly-added rule files (`git show` 128), and `--working`/`--staged` baseline tampering bypass | Blocker | **Fixed (v3):** `--config` replaces `.gate.md` (coexists with `.greptile/`); normalized in-repo paths & external-config rules; recursive `.greptile/**`; baseline from `<base>` (commit) or `HEAD` (working/staged); empty baseline for newly added files |
| 16 | R2: Design, Ponytail, Readiness, Comprehension | Built-in `mode: off` on `threat-modeler` or all reviewers allowed false `READY` `5/5`; `Ignore Patterns` vs `threat-modeler` ambiguity | Major | **Fixed (v3):** `threat-modeler` restricted to `auto | always`; suppressing any other triggered built-in reviewer caps `intrinsic_confidence <= 4` (`disabled by config`); zero-reviewers-ran forces `INCOMPLETE COVERAGE`; `Ignore Patterns` never excludes `threat-modeler` |
| 17 | R2: Comprehension, Design, Readiness, Ponytail | Verdict precedence (`INCOMPLETE COVERAGE` vs `NEEDS FIXES`), `READY` vs `READY WITH NOTES` overlap on `Nice to have`, missing workspace-integrity cap, flowchart routing, full staged/untracked workspace snapshot | Major | **Fixed (v3):** Strict top-to-bottom Verdict partition; added workspace integrity failure to `<= 4` cap & aborted fix loop; aligned flowchart; expanded workspace snapshot to `HEAD`, `status --porcelain -uall`, `git diff`, `git diff --cached`, and untracked hashes |
| 18 | R2: Comprehension, Design | `doc-auditor` lacks `Bash` on large diffs; fix-loop `git diff <base>` pulls in upstream commits and drops new untracked files; decline branches on confirmation guards; read-only freshness definition | Major | **Fixed (v3):** Orchestrator passes filtered diff slice to `doc-auditor` on large diffs; fix-loop uses `git diff $(git merge-base <base> HEAD)` + untracked files; specified decline branches, unborn `HEAD`, polyglot first-match order, and read-only freshness check |
| 19 | R2: Comprehension, Design, Readiness | Conditional `references/config-and-rules.md` for 8 KB margin; dangling `"Rule 1"` wording; remaining glossary terms; exact `description` char counts | Nit | **Fixed (v3)** |

- **Review status:** Complete (all Round 1, Round 2, and Round 3 Blockers, Majors, and Nits resolved or user-dispositioned)
- **Final approval:** Approved by user on 2026-12-02 ("Approve spec and create Epic + 4 Stories in .beads/")
