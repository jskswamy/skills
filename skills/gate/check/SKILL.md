---
name: check
description: "Use when vetting changes before pushing commits to trunk or opening a PR (\"gate check\", \"vet my changes\", \"pre-push review\", \"local threat model\", \"run gate before pushing\"); runs deterministic checks and parallel fresh-context security, logic, hygiene, and doc-sync reviewers."
argument-hint: "[--base <ref>] [--staged|--working] [--skip-local-checks] [--model <name>] [--config <path>]"
metadata:
  short-description: "Local pre-push quality and security gate. [--base <ref>] [--staged|--working] [--model <name>] [--config <path>]"
---

# Gate Check Skill

Zero-config local pre-push and pre-merge quality and security gate. Requires no configuration files; layers optional `.greptile/` and `.gate.md` (or `--config <path>`) when present.

## Arguments

- `--base <ref>`: Review `git diff <ref>...HEAD` (mutually exclusive with `--staged`, `--working`).
- `--staged`: Review `git diff --cached` (mutually exclusive with `--working`, `--base`).
- `--working`: Review `git diff HEAD` plus untracked non-ignored files.
- `--skip-local-checks`: Skip Phase 0 checks (caps confidence `<= 4`).
- `--model <name>`: Override reviewer subagent model when supported by the harness.
- `--config <path>`: Replace repo-root `.gate.md` (coexists with `.greptile/`).

## Codebase Transport

Prefer MCP first. If its tools are absent or the server is unreachable, automatically try the CLI without asking:

```bash
command -v codebase-memory-mcp
codebase-memory-mcp cli --json list_projects
```

Set `codebase_transport` to `mcp`, `cli`, or `none` (unindexed/unavailable: fall back to `rg` and `Read` without failing). For CLI calls, pipe JSON arguments to `codebase-memory-mcp cli --json <tool>` via stdin; inspect `isError` and read `content[]` text. Query and indexing errors are not transport failures: report them accurately, not as missing MCP. Retry MCP failures via CLI; never auto-install or re-index without consent.

## Execution Flow

### Step 1: Resolve Diff Scope and Changed Files

1. Reject mutually exclusive scope flags (`--staged`, `--working`, `--base`). Verify `--config <path>` is a readable regular file if passed.
2. Check `git rev-parse --verify HEAD`: on unborn `HEAD`, review `git diff --cached` plus untracked non-ignored files.
3. Resolve scope:
   - `--staged`: `git diff --cached`. Check `git diff --quiet`; warn if unstaged edits exist (Phase 0 commands and file reads observe the working tree).
   - `--working`: `git diff HEAD` + `git ls-files --others --exclude-standard`.
   - `--base <ref>`: `git diff <ref>...HEAD` (warn if dirty).
   - Default: resolve base `@{u}` -> `git symbolic-ref --short refs/remotes/origin/HEAD` -> `origin/main` -> `main` -> `master`. If commits exist ahead of `<base>`, review `git diff <base>...HEAD` (warn if dirty). If unpushed commits exist with no detectable base, ask for `<base>`. If 0 unpushed commits exist, review `git diff HEAD` + untracked non-ignored files.
4. Build `changed_files` from `git -c core.quotepath=false diff --name-status ...` merged with untracked files (working modes). Exclude binaries, untracked files `> 100 KB`, and secret patterns (`.env*`, `*.pem`, `*.key`, `*credentials*`, `*secret*`), warning on each. Exit `"Nothing to review"` if empty.

### Step 2: Phase 0 Deterministic Checks (Fail Fast)

Skip only if `--skip-local-checks` is passed. Capture pre-Phase-0 workspace snapshot (`git rev-parse --verify HEAD 2>/dev/null || echo UNBORN`, `git status --porcelain -uall`, hashes of `git diff`, `git diff --cached`, and untracked non-ignored files).

1. **Pre-commit** (`.pre-commit-config.yaml` + `pre-commit` on `PATH`): `--staged` runs bare `pre-commit run`; commit scope runs `--from-ref <base> --to-ref HEAD`; working scope runs `--files` on `--diff-filter=ACMR` + untracked files.
2. **Tests:** Use `.gate.md` / `--config` `## Verification Commands` if defined; else first match in order: `go.mod` -> `go test ./...`, `package.json` -> `npm test`, `Cargo.toml` -> `cargo test`, `pyproject.toml` -> `pytest` (none -> note in `Coverage`, no cap). Never auto-run release/deploy/watch/DB-reset targets; 5-minute per-command timeout.
3. **Untrusted-source guard:** If any command source (`.gate.md`, `--config`, `.pre-commit-config.yaml`, `Makefile`, `package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`) changed in `changed_files` (or external `--config` has commands), print exact commands and ask the user to confirm before executing. If declined, skip Phase 0 (cap `<= 4`) or abort.
4. Stop on failure or if post-Phase-0 snapshot differs (workspace mutated).

### Step 3: Optional Repo Rules and Codebase Index

1. If `.greptile/`, `greptile.json`, `.gate.md`, or `--config <path>` exists, read `references/config-and-rules.md` and follow it. Otherwise proceed zero-config.
2. Resolve `## Codebase Transport` (`list_projects` matched strictly by exact `root_path` = `git rev-parse --show-toplevel`). If indexed, perform a read-only freshness check against `.claude/codebase.local.md` and `index_status` (never auto-call `index_repository`) -> `index_freshness: fresh | stale | unindexed`.

### Step 4: Dispatch Tier and Dynamic Model Selection

1. Detect dispatch tier **first**:
   - **Tier 1:** Registered plugin agents (`gate:threat-modeler`, `gate:logic-reviewer`, `gate:hygiene-reviewer`, `gate:doc-auditor`).
   - **Tier 2:** Generic fresh-context subagents (no registered `gate` agents) — read lenses from `references/inline-fallback.md`.
   - **Tier 3:** No subagent tool — skip model selection, warn if `--model` set, run `references/inline-fallback.md` inline (cap `<= 4`).
2. For Tier 1 / Tier 2 (zero hardcoded catalogs):
   - `--model <name>`: warn and inherit if non-selectable; else validate (fail fast if invalid) and confirm before downgrading below active model (if declined, inherit).
   - Otherwise, auto-escalate if a strictly higher tier is exposed and announce it; at ceiling or non-selectable, announce once and inherit automatically with zero blocking prompts.

### Step 5: Parallel Fan-Out and Workspace Integrity Check

Capture pre-Step-5 full workspace snapshot (same as Step 2). Pass bounded payload (`scope_mode`, `diff_command`, `--stat`, `changed_files`, `untracked_files`, `codebase_transport`, `project`, `index_freshness`, fenced baseline rules). Exclude binaries, lockfiles, snapshots, and `Ignore Patterns` (except `gate:threat-modeler`) from inlined diff; inline diff only if `<= 20 KB` and `<= 400` lines. When over cap, pass `gate:doc-auditor` a `<= 20 KB` filtered diff slice of its triggered files.

Dispatch triggered reviewers in parallel:
- `gate:threat-modeler` (`auto | always`, never `off`): security/auth/crypto/exec/sandbox/network/paths/CI/hooks/manifests/secrets/rule files or trust boundaries; always run if unsure.
- `gate:logic-reviewer`: always (unless `mode: off`, capping `<= 4`).
- `gate:hygiene-reviewer`: any non-prose file changed.
- `gate:doc-auditor`: CLI flags, schemas, public APIs, manifests, docs, or doc-sync globs changed.
- Custom reviewers from `.gate.md` (`<= 4` active; generic read-only subagent or Tier 3 lens).

Verify post-Step-5 snapshot matches pre-Step-5 (mutation -> `INCOMPLETE COVERAGE`, cap `<= 4`, abort fix loop). Validate every reviewer's required sections and `### Findings` / `None.` sentinel.

### Step 6: Consolidate, Score, Verdict and Fix Loop

Read `references/scoring-and-report.md` and follow it.
