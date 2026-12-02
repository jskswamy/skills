# Gate Scoring, Verdict, Report and Fix Loop

Follow this contract during Step 6 after all triggered reviewers complete and the post-Step-5 workspace integrity check finishes.

## 1. Validate Reviewer Outputs

Verify every dispatched reviewer returned its required sections and a valid `### Findings` section containing either numbered entries or the exact zero-findings sentinel `None.`:
- `gate:threat-modeler`: `## Threat-Model Sweep`, `Threat Risk: X/5`, `Attack surface change:`, `### Boundary Input Trace`, `### Vectors`, `### Findings`. Also verify the hard invariant: any `Validated? no` row has `Threat Risk >= 3/5`, an unmitigated vector `>= 3/5`, and a matching `Must fix` finding (if a reviewer violated the invariant, promote it to `Must fix` and record the warning).
- `gate:logic-reviewer`: `### Callers & Callees Checked`, `### Findings`.
- `gate:hygiene-reviewer`: `### Findings`.
- `gate:doc-auditor`: `### Doc-Sync Audit`, `### Findings`.
- Custom reviewers: `### Findings`.

Any errored, timed-out, or malformed reviewer is recorded as `failed (<reason>)` in `Coverage` and never treated as "0 findings".

## 2. Deduplicate and Enforce Evidence Floor

1. Drop any speculative finding that lacks both a verifiable location (`path:line`, or `MISSING: <expected-path>` for missing-doc/deleted-guard findings) and a concrete failure or code-vs-doc mismatch scenario.
2. Deduplicate overlapping findings across reviewers by `(file, adjacent lines +/- 3, root_cause)`:
   - Keep the **highest severity** (`Must fix` > `Should fix` > `Nice to have`).
   - Preserve any threat-vector linkage.
   - Union reviewer attributions (e.g., `[threat-modeler, logic-reviewer]`).
3. Group remaining findings strictly under `### Must fix`, `### Should fix`, and `### Nice to have`, numbered continuously (`1..N`).

## 3. Coupled Confidence Score and Strict Verdict Partition

Compute:
- `unique_blockers = count(deduplicated Must fix) + count(unmitigated_vectors >= 3/5 not already represented by a Must fix)`
- `intrinsic_confidence`:
  - Starts at `5`.
  - Cap at `<= 4` if **any** of these hold:
    - `>= 1` `Should fix` finding exists
    - `--skip-local-checks` was passed or user declined Phase 0 confirmation
    - Tier 3 inline fallback ran (no context isolation)
    - Any built-in reviewer whose default trigger matched was disabled via `mode: off`, or `> 4` custom reviewers triggered (overflow skipped)
    - Any triggered reviewer errored, timed out, or returned malformed output
    - Zero reviewers ran
    - Post-Step-5 workspace integrity check failed
  - Cap at `<= 3` if `>= 2` `Should fix` findings affect risky or untested paths.
- Final confidence: `confidence = max(1, min(intrinsic_confidence, 5 - unique_blockers))`

Determine `Verdict` in **strict top-to-bottom precedence** (first match wins):
1. Post-Step-5 workspace integrity check failed -> **`INCOMPLETE COVERAGE`** (abort fix loop; stop).
2. `unique_blockers > 0` -> **`NEEDS FIXES`** (still surfacing any failed reviewer in `Coverage` and confidence cap).
3. Any triggered reviewer errored/malformed OR zero reviewers ran -> **`INCOMPLETE COVERAGE`**.
4. `confidence < 5` OR `Should fix > 0` OR `Nice to have > 0` -> **`READY WITH NOTES`**.
5. Else (`confidence == 5`, `0` findings of any severity, complete coverage) -> **`READY`**.

## 4. Consolidated Report Format

```markdown
## Gate Report

**What this change does:** <2-3 sentences>

### Coverage
- **Scope:** `<scope_mode>` (`<base or HEAD>`)
- **Phase 0:** <passed | skipped (--skip-local-checks / declined) | no auto-detected commands>
- **Dispatch:** <Tier 1 | Tier 2 | Tier 3 inline> | **Model:** `<selected or inherit>`
- **Codebase index:** `codebase_transport=<mcp|cli|none>` (`index_freshness=<fresh|stale|unindexed>`)
- **Rule overlays:** <none (zero-config) | .greptile/, .gate.md, modified rule warnings>
- **Reviewers:** <per-reviewer status: ran | skipped (not triggered) | disabled by config | failed (reason)>

## Threat-Model Sweep
<verbatim threat-modeler sweep when threat-modeler ran>

### Must fix
<numbered findings, or omit empty group>

### Should fix
<numbered findings, or omit empty group>

### Nice to have
<numbered findings, or omit empty group>

**Verdict:** `<READY | READY WITH NOTES | NEEDS FIXES | INCOMPLETE COVERAGE>`
**Confidence:** `<1-5>/5`
```

## 5. Local Fix Loop and Re-Verification

- If a post-Step-5 workspace integrity violation occurred, do **not** offer an automated fix loop; instruct the user to inspect the unexpected workspace mutation.
- If `Verdict` is `READY`, or (`INCOMPLETE COVERAGE` / `READY WITH NOTES` with `0` findings), report the result and stop.
- Otherwise (whenever any finding exists), ask whether to fix selected findings locally now.
- After applying local fixes, offer to re-run `$gate:check` to verify a clean push:
  - For commit-scoped runs (`--base` or default unpushed commits), re-verify `git diff $(git merge-base <base> HEAD)` merged with untracked non-ignored files (applying Step 1's binary/size/secret filters) so both prior unpushed commits and new local fixes (including newly created files) are covered without pulling in unrelated upstream commits.
  - For `--staged` runs, prompt the user to stage their fixes before re-running `--staged`.
