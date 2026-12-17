# Whole-Program Impact Closure and Diff Sharding

Read this reference in Step 3 and Step 5 so reviewers inspect the **complete affected closure** instead of stopping at a local diff window.

## 1. Worktree-Aware Codebase Index Resolution

In Step 3, resolve the indexed project for `codebase-memory-mcp`:
1. Match `list_projects` against `git rev-parse --show-toplevel`.
2. If no exact match exists and the workspace is a linked git worktree (`git rev-parse --git-common-dir` differs from `git rev-parse --git-dir`), fall back to matching `dirname(realpath(git rev-parse --git-common-dir))`.
3. When matched via common-dir fallback, set `index_freshness: stale` (never `fresh`) so reviewers treat graph edges as discovery hints and verify every caller/callee against live worktree files.

## 2. Pre-Fan-Out Impact Closure Bundle (`impact_closure`)

Before dispatching reviewers in Step 5, build a compact, bounded closure manifest (`<= 12 KB`) covering three classes of blast radius:

1. **Contract-change caller closure:**
   - Identify exported or cross-package symbols whose signature, return-value contract (e.g., can now return `""`, `nil`, or a new error), default behavior, or side effect changed in the diff.
   - Enumerate **every caller** outside the diff using `trace_path` / `search_graph` (when indexed) supplemented by deterministic `rg` / `git grep` (always for added/renamed symbols or unindexed/worktree repos).
   - Attach the complete `symbol -> caller file:line` manifest in `impact_closure` so `gate-logic-reviewer` and `gate-threat-modeler` audit 100% of affected callers in Round 1 rather than missing callers beyond the 15-file read cap.

2. **Sibling & cross-platform parity closure:**
   - Whenever the diff hardens or alters an environment variable reader (e.g., `XDG_*`, `HOME`, `PATH`, config/auth env vars), path/symlink/quoting validator, parser/unmarshaler, or store/guard helper, grep the repository for **sibling implementations** reading the same env var or operating in the same guard/store package.
   - Whenever an OS- or build-tag-specific file changes (`*_darwin.*`, `*_linux.*`, `*_windows.*`, `//go:build`), list its platform counterpart files in `impact_closure` so reviewers verify behavioral parity.

3. **Schema, wire & consumer closure:**
   - Whenever a config schema, IPC/RPC/HTTP payload, CLI flag, or persisted file format changes, list its matching schema files, serializers/deserializers, and CLI/doc entry points.

## 3. Large-Diff Sharding (`> 1,500` Non-Test Lines)

When the total non-test diff exceeds `1,500` lines (e.g., whole-branch or refactor audits):
- Do **not** dump a single monolithic 10k-line diff into one reviewer context (risks compaction stalls).
- Partition `gate-threat-modeler` and `gate-logic-reviewer` into **2 to 4 disjoint shards** by trust boundary or top-level package group (e.g., `security/sandbox/auth` vs `config/storage/CLI`), passing each shard its focused diff slice, full `--stat`, and the relevant subset of `impact_closure`.
- Merge sharded outputs in Step 6 before cross-lens synthesis and deduplication; any failed shard marks `INCOMPLETE COVERAGE` (never treated as 0 findings).
