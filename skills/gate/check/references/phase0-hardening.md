# Phase 0 Active Execution Hardening and Non-Functional Budgets

Read this reference in Step 2 (unless `--skip-local-checks` is set or the user declined untrusted-source confirmation). All commands remain read-only/non-destructive, enforce the 5-minute timeout, and must not mutate the working tree.

## 1. Touched-Package Concurrency and Order Amplification

After the baseline test command passes, amplify tests **only for packages/modules touched by the diff** when the ecosystem supports it without installing new tools:
- **Go (`go.mod`):** `go test -race -shuffle=on -count=2 <touched-packages>` (skip if `-race` requires unavailable CGO/toolchain and record in `Coverage`).
- **Node / TypeScript (`package.json`):** run touched test files twice when a targeted runner (`node --test`, `vitest`, `jest`) is already configured.
- **Python (`pyproject.toml`):** `pytest --count=2` or repeated run on touched test files if available.
- **Rust (`Cargo.toml`):** `cargo test --lib <touched-crate>` (or targeted module filter).

Any failure or race here fails Phase 0 fast with the exact seed/stack trace.

## 2. Adversarial / Fuzz Seed Verification

When touched packages contain fuzz or property tests (e.g., Go `Fuzz*` functions in changed packages, Hypothesis/fast-check suites):
- Run the existing seed corpus deterministically (e.g., Go runs `Fuzz*` seed corpora automatically under `go test`; if a new parser/validator `Fuzz*` target was added or modified in the diff, optionally run a bounded `-fuzz=<Target> -fuzztime=5s` smoke pass).
- Never modify `testdata/fuzz` during Phase 0; if fuzzing writes a crash artifact, stop and report the failing input immediately.

## 3. Cross-OS and Build-Tag Compile Parity

When the diff modifies OS-specific files (`*_linux.*`, `*_darwin.*`, `*_windows.*`, `//go:build`, `#[cfg(...)]`) or platform sandbox/guard packages:
- Run a fast compile-only check for the alternate-OS target when supported without CGO cross-toolchains (e.g., Go: `CGO_ENABLED=0 GOOS=linux go build <non-cgo-packages>` or `GOOS=linux go vet` where valid).
- If full cross-OS test execution requires a container or remote runner unavailable locally (e.g., Docker blocked in sandbox), record `cross-OS: <platform> unverified locally` explicitly in `Coverage` rather than silently claiming full parity.

## 4. Non-Functional Delta and Optional `## Budgets`

Always compute a lightweight deterministic delta summary for `Coverage`:
- **Dependency surface delta:** Parse diff of manifests (`go.mod`, `package.json`, `Cargo.toml`, `pyproject.toml`) to list added/removed direct dependencies and net transitive count change. If new direct dependencies were added, pass them to `gate:threat-modeler`.
- **Optional `.gate.md` `## Budgets`:** When `.gate.md` defines `## Budgets` (e.g., `max_new_direct_deps`, `max_test_seconds`, `max_binary_mb`), compare measured values: non-hard breaches emit a `Should fix` carried into Step 6 without aborting Phase 0; breaches marked `hard:` emit a `Must fix` and stop Phase 0 fast.
