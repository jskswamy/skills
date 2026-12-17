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
/gate:check --spec docs/specs/feature.md
```

- **Phase 0 (fail fast & harden):** Runs `pre-commit` (when `.pre-commit-config.yaml` and `pre-commit` exist) plus the first matching safe test command (`go.mod` -> `go test ./...`, `package.json` -> `npm test`, `Cargo.toml` -> `cargo test`, `pyproject.toml` -> `pytest`), followed by touched-package race/shuffle amplification, fuzz seed smoke checks, cross-OS compile checks, and manifest/budget deltas. Prompts for confirmation if any command source changed in the diff or working tree.
- **Whole-program impact closure & sharding:** Resolves `codebase-memory-mcp` (including linked git worktrees via `git-common-dir`), computes complete caller and sibling/platform parity manifests before fan-out, and shards large diffs (`> 1,500` non-test lines) so reviewers never stall or miss out-of-diff callers.
- **Fresh-context reviewers:** Dispatches applicable read-only reviewers in parallel (`gate-threat-modeler`, `gate-logic-reviewer`, `gate-hygiene-reviewer`, `gate-doc-auditor`) checking parser-vs-decoder equivalence, spec/invariant compliance (`--spec`), temporal transition/rollback safety (`N-1 -> N -> N-1`), sibling parity, assertion strength, and doc sync.
- **Cross-lens synthesis & coupled verdict (`1-5`):** Correlates findings across lenses, challenges `Validated? yes` claims before `READY`, deduplicates with an evidence floor, verifies pre/post workspace integrity, and reports `Reversibility`, `Verdict`, and `Confidence`.

## Optional Repository Overlays

No config file is required. To scaffold or update optional repo-local rules interactively (including built-in reviewer overrides and custom additional reviewers), run `/skill:gate-setup [--format gate|greptile]` (`gate` writes `.gate.md`; `greptile` writes `.greptile/rules.md` and `.greptile/skills/threat-model.md`). To promote defects that escaped into CI or PR review into regression tests or git-tracked `## Learned Invariants`, run `/skill:gate-learn [--pr <num>] [--file <path>] [description]`. Because `setup` and `learn` are hidden (`disable-model-invocation: true`), Pi and omp invoke them via `/skill:gate-setup` and `/skill:gate-learn`.

When present, `/gate:check` automatically layers:

1. **`.greptile/` (and `greptile.json`, read-only):** Reuses existing Greptile `ignorePatterns`, `rules.md`, and `skills/*.md` (`*threat*`/`*sec*` -> `gate-threat-modeler`, `*doc*` -> `gate-doc-auditor`, others -> `gate-logic-reviewer` + `gate-hygiene-reviewer`) so local checks stay aligned with CI.
2. **`.gate.md` (or `--config <path>`):** Coexists with `.greptile/` and optionally defines:
   - `## Verification Commands` — override Phase 0 commands
   - `## Reviewers` — configure `### Built-in Reviewers` (`mode: auto | always | off` and additive `triggers`; `threat-modeler` cannot be disabled) and `### Custom Reviewers` (up to 4 extra repo-specific reviewers with `name`, `triggers`, and a repo-local `rubric` file or inline bullets)
   - `## Trust Boundaries` — additive threat-model boundaries and path globs
   - `## Invariants` — load-bearing system invariants audited on every run
   - `## Budgets` — optional non-functional limits (`max_new_direct_deps`, `max_test_seconds`, `max_binary_mb`)
   - `## Learned Invariants` — concise, dated git-tracked invariants maintained via `/skill:gate-learn` (`<= 25` entries)
   - `## Doc-Sync Pairs` — `code-glob -> doc-path` mappings
   - `## Review Rules` — additive repo conventions
   - `## Ignore Patterns` — excluded paths for non-security review noise (never blinds `gate-threat-modeler`)

Modified, added, deleted, or dirty rule/config files automatically trigger `gate-threat-modeler` and enforce baseline rules from `<base>` (or `HEAD` in working/staged runs).

## Harness Support

See `docs/command-skill-map.md` for full invocation forms across harnesses.

| Harness | Skill entry form (`check` / hidden `setup`, `learn`) | Agent dispatch |
|---|---|---|
| Claude Code | `/<plugin>:<skill>` (all) | Parallel native subagents (`gate:<role>`) with write-tool denial and dynamic higher-tier model escalation |
| Antigravity | `/<plugin>:<skill>` (all) | Parallel native subagents (`gate-<role>`) with prompt-enforced read-only + workspace integrity check |
| OpenCode | `/<plugin>-<skill>` (all; `setup` and `learn` set `autoinvoke: false`) | Parallel native subagents (`gate-<role>`) with prompt-enforced read-only + workspace integrity check |
| omp | `/<plugin>:<skill>` (`check`) / `/skill:<plugin>-<skill>` (`setup`, `learn`) | Parallel native subagents (`gate-<role>`) with prompt-enforced read-only + workspace integrity check |
| Codex | `$<plugin>:<skill>` (all; `setup` and `learn` hidden via `agents/openai.yaml`) | Generic fresh-context subagents (if available) or sequential inline lenses |
| Pi | `/<plugin>-<skill>` (`check`) / `/skill:<plugin>-<skill>` (`setup`, `learn`) | Sequential inline lenses (`references/inline-fallback.md`) |
| Agent Plugins | Portable skills | Generic subagents (if supported by host) or sequential inline lenses |

## Relationship to Sibling Plugins

- **`commit-tools-validate-commits`**: Validates commit message style, AI-attribution leaks, and commit history hygiene.
- **`refactor-scan`**: Scans diffs or packages for Fowler refactoring patterns and files Beads issues.
- **`gate-check`**: Vets code security, caller impact, operational hygiene, and doc synchronization before push or merge. When `gate` is installed, `/craft:build` automatically runs `/gate:check --base "$STORY_BASE_SHA"` (or `--working` under `--no-commit`) before commit polish and closing a story.
