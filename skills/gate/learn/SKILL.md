---
name: learn
description: "Use when capturing an escaped defect from CI, PR review, or production into deterministic local gate memory (\"gate learn\", \"record gate lesson\", \"add learned invariant\"); recommends a regression test first and appends a concise invariant to .gate.md."
argument-hint: "[--pr <num>] [--file <path>] [description]"
disable-model-invocation: true
metadata:
  short-description: "Promote an escaped defect into a test or .gate.md Learned Invariant. [--pr <num>] [--file <path>]"
---

# Gate Learn Skill

Git-native feedback loop for `/gate:check`. Turns defects that escaped local gating (CI failures, automated PR review findings, human review comments, or post-merge bugs) into **deterministic, versioned, team-shared checks** — never opaque local-only memory.

## Arguments

- `--pr <num>`: Optional PR number to fetch review comments via `gh` when available (fails cleanly with a prompt to paste the comment if `gh` is unavailable or sandbox-blocked).
- `--file <path>`: Optional target config file (defaults to repo-root `.gate.md`; validates containment inside `git rev-parse --show-toplevel` via lexical-before-`realpath`, `<= 16 KB`).
- `[description]`: Free-text description of the escaped defect, root cause, or review finding.

## Execution Flow

### Step 1: Gather the Escaped Defect

1. Collect the concrete defect: what failed or was flagged, exact `file:line` or subsystem, root cause class (e.g., `yaml-merge-key-bypass`, `empty-xdg-cwd-fallback`, `channel-cancel-drop`), and why `/gate:check` missed it.
2. If `--pr <num>` was passed, inspect PR review comments read-only (`gh api repos/{owner}/{repo}/pulls/<num>/comments`); if blocked or offline, ask the user to paste the relevant finding.
3. Never record secrets, credentials, tokens, or personal PII.

### Step 2: Classify Promotion Tier (Deterministic First)

Always prefer the strongest deterministic enforcement layer:
1. **Tier A — Regression / Property Test (Preferred):** If the bug class can be caught by a unit, fuzz, schema, or lint test, propose the concrete test location and assertion first so Phase 0 enforces it automatically forever.
2. **Tier B — `.gate.md` `## Learned Invariants`:** When the defect represents a reusable review invariant across future changes (e.g., parser-vs-decoder equivalence, sibling-helper parity, protocol compatibility), draft a single-line invariant entry:
   ```markdown
   - [YYYY-MM-DD] `<root-cause-tag>` (`<scope-glob>`): <imperative check and concrete failure mode>.
   ```

### Step 3: Prune, Preview, and Confirm

1. Inspect existing `## Learned Invariants` in `.gate.md` (creating the section if absent, without touching other sections).
2. **Deduplicate & Cap (`<= 25` active entries):**
   - Merge overlapping entries into one sharper rule rather than appending duplicates.
   - If adding the entry would exceed 25 entries, propose pruning or promoting older entries into automated tests before writing.
3. Show the exact diff to `.gate.md` (and any proposed test file) and ask for user confirmation before writing.
4. After writing, remind the user that `.gate.md` changes are audited by `gate:threat-modeler` on the next `/gate:check` run and should be committed with the fix so teammates and CI share the invariant.
