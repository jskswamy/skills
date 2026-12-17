# Gate Setup Canonical Templates

Use these templates when scaffolding `.gate.md` or `.greptile/` files during `/skill:gate-setup`. Omit any section the user chose to skip.

## `.gate.md` Template

```markdown
# Gate Configuration

## Verification Commands
- `npm run validate && npm test`

## Reviewers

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
  triggers: ["migrations/**", "db/schema/**"]
  rubric:
    - Flag destructive schema drops or table rewrites without a rollback path.
    - Require idempotent or backwards-compatible expand/contract migrations.
```

*(A custom reviewer may also set `rubric: .gate-reviewers/<name>.md` using a repo-relative Markdown file `<= 16 KB` inside the repository root.)*

```markdown
## Trust Boundaries
- Untrusted config/input parsers (`internal/config/**`, `pkg/parse/**`)
- Shell/exec and filesystem path helpers (`internal/exec/**`)

## Invariants
- All external path/env inputs fail closed when unset, relative, or containing control characters.

## Budgets
- `max_new_direct_deps: 0`
- `max_test_seconds: 120`

## Learned Invariants
<!-- Managed via /skill:gate-learn (<= 25 active entries; promote durable rules into tests) -->

## Doc-Sync Pairs
- `cmd/**` -> `README.md`
- `schemas/**` -> `docs/config.md`

## Review Rules
- Keep public CLI flags and error messages backwards-compatible.

## Ignore Patterns
- `**/*.generated.*`
- `testdata/snapshots/**`
```

## `.greptile/` Templates

### `.greptile/rules.md`

```markdown
# Repository Review Rules

## Trust Boundaries
- <Add repo-specific security boundaries and sensitive paths>

## Doc-Sync Expectations
- Changes under `<code-glob>` must keep `<doc-path>` in sync.

## Conventions
- <Add repo-specific review conventions>
```

### `.greptile/skills/threat-model.md`

```markdown
# Threat Model Skill

Trace every untrusted external input entering `<sensitive paths>` to its sink and verify explicit validation, authorization, and path/command containment. Flag any unvalidated boundary input as a blocking finding.
```
