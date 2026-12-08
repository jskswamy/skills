Environment state (synthetic):
- Date: 2026-12-08 (Tuesday)
- `${XDG_CONFIG_HOME:-$HOME/.config}/cadence/config.yaml`:
```yaml
version: 1
calendar:
  provider: none
things:
  enabled: true
capacities:
  cli: cap
contexts:
  - id: work
    enabled: true
    description: "Engineering work, PRs, and team docs"
    capacities:
      space: "work-space"
    things:
      area: "Work"
      tags: []
    routing:
      calendar_accounts: []
      keywords: ["pr", "oauth", "ci", "runbook"]
    connectors:
      - type: github
        enabled: true
        orgs: ["acme-org"]
```
- Things 3 `Work` Today tasks (15 total):
  1. Ship OAuth token rotation fix (P0, due today)
  2. Review PR #214 rate-limit middleware
  3. Review PR #219 audit log exporter
  4. Reply to Alice on staging deploy window
  5. Update runbook for Redis failover
  6. Triage flaky integration test in CI
  7. Prepare slides for Friday architecture sync
  8. Rotate staging API key
  9. Check Datadog alert thresholds
  10. Clean up stale feature flags
  11. Follow up with vendor on SOC2 questionnaire
  12. Draft onboarding checklist for new engineer
  13. Review dependency bump PRs
  14. Archive Q3 incident postmortems
  15. Organize local scratch scripts
- GitHub open PRs (`acme-org`):
  - PR #214 "Enforce per-tenant rate limits" (https://github.com/acme-org/api/pull/214)
  - PR #219 "Stream audit logs to object storage" (https://github.com/acme-org/api/pull/219)
- Capacities `work-space` Daily Note for 2026-12-08: empty
