# Gate Plugin

Trunk-based local pre-push and pre-merge quality and security gate for `jskswamy/skills`. Catches deterministic build/lint/test failures first, then runs fresh-context read-only threat-modeling, caller-aware logic, operational hygiene, and documentation-sync reviewers locally before you push.

## Zero-Config Quickstart

`/gate:check` works out of the box in any git repository with **no configuration files**:

```text
/gate:check
/gate:check --base main
/gate:check --staged
/gate:check --working
/gate:check --skip-local-checks
/gate:check --model <name>
/gate:check --config path/to/gate.md
```

- **Phase 0 (fail fast):** Runs `pre-commit` (when `.pre-commit-config.yaml` and `pre-commit` exist) plus the first matching safe test command (`go.mod` -> `go test ./...`, `package.json` -> `npm test`, `Cargo.toml` -> `cargo test`, `pyproject.toml` -> `pytest`). Prompts for confirmation if any command source changed in the diff or working tree.
- **Fresh-context reviewers:** Dispatches applicable read-only reviewers in parallel (`gate-threat-modeler`, `gate-logic-reviewer`, `gate-hygiene-reviewer`, `gate-doc-auditor`) using `codebase-memory-mcp` (MCP-first, automatic CLI fallback, `rg`/file-read fallback when unindexed).
- **Coupled verdict and confidence (`1-5`):** Deduplicates findings, enforces an evidence floor, checks pre/post workspace integrity, and computes a deterministic verdict (`READY`, `READY WITH NOTES`, `NEEDS FIXES`, or `INCOMPLETE COVERAGE`).

## Optional Repository Overlays

No config file is required. To scaffold or update optional repo-local rules interactively (including built-in reviewer overrides and custom additional reviewers), run `/skill:gate-setup [--format gate|greptile]` (`gate` writes `.gate.md`; `greptile` writes `.greptile/rules.md` and `.greptile/skills/threat-model.md`). Because `setup` is hidden (`disable-model-invocation: true`), Pi and omp invoke it via `/skill:gate-setup`.

When present, `/gate:check` automatically layers:

1. **`.greptile/` (and `greptile.json`, read-only):** Reuses existing Greptile `ignorePatterns`, `rules.md`, and `skills/*.md` (`*threat*`/`*sec*` -> `gate-threat-modeler`, `*doc*` -> `gate-doc-auditor`, others -> `gate-logic-reviewer` + `gate-hygiene-reviewer`) so local checks stay aligned with CI.
2. **`.gate.md` (or `--config <path>`):** Coexists with `.greptile/` and optionally defines:
   - `## Verification Commands` — override Phase 0 commands
   - `## Reviewers` — configure `### Built-in Reviewers` (`mode: auto | always | off` and additive `triggers`; `threat-modeler` cannot be disabled) and `### Custom Reviewers` (up to 4 extra repo-specific reviewers with `name`, `triggers`, and a repo-local `rubric` file or inline bullets)
   - `## Trust Boundaries` — additive threat-model boundaries and path globs
   - `## Doc-Sync Pairs` — `code-glob -> doc-path` mappings
   - `## Review Rules` — additive repo conventions
   - `## Ignore Patterns` — excluded paths for non-security review noise (never blinds `gate-threat-modeler`)

Modified, added, deleted, or dirty rule/config files automatically trigger `gate-threat-modeler` and enforce baseline rules from `<base>` (or `HEAD` in working/staged runs).

## Harness Support

See `docs/command-skill-map.md` for full invocation forms across harnesses.

| Harness | Skill entry form (`check` / hidden `setup`) | Agent dispatch |
|---|---|---|
| Claude Code | `/<plugin>:<skill>` (both) | Parallel native subagents (`gate:<role>`) with write-tool denial and dynamic higher-tier model escalation |
| Antigravity | `/<plugin>:<skill>` (both) | Parallel native subagents (`gate-<role>`) with prompt-enforced read-only + workspace integrity check |
| OpenCode | `/<plugin>-<skill>` (both; `setup` sets `autoinvoke: false`) | Parallel native subagents (`gate-<role>`) with prompt-enforced read-only + workspace integrity check |
| omp | `/<plugin>:<skill>` (`check`) / `/skill:<plugin>-<skill>` (`setup`) | Parallel native subagents (`gate-<role>`) with prompt-enforced read-only + workspace integrity check |
| Codex | `$<plugin>:<skill>` (both; `setup` hidden via `agents/openai.yaml`) | Generic fresh-context subagents (if available) or sequential inline lenses |
| Pi | `/<plugin>-<skill>` (`check`) / `/skill:<plugin>-<skill>` (`setup`) | Sequential inline lenses (`references/inline-fallback.md`) |
| Agent Plugins | Portable skills | Generic subagents (if supported by host) or sequential inline lenses |

## Relationship to Sibling Plugins

- **`commit-tools-validate-commits`**: Validates commit message style, AI-attribution leaks, and commit history hygiene.
- **`refactor-scan`**: Scans diffs or packages for Fowler refactoring patterns and files Beads issues.
- **`gate-check`**: Vets code security, caller impact, operational hygiene, and doc synchronization before push or merge. When `gate` is installed, `/craft:build` automatically runs `/gate:check --base "$STORY_BASE_SHA"` (or `--working` under `--no-commit`) before commit polish and closing a story.
