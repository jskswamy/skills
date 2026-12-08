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
      keywords: ["pr", "rfc", "api", "webhook"]
    connectors:
      - type: github
        enabled: true
        orgs: ["acme-org"]
  - id: personal
    enabled: true
    description: "Personal errands and home projects"
    capacities:
      space: "personal-space"
    things:
      area: "Personal"
      tags: []
    routing:
      calendar_accounts: []
      keywords: ["passport", "personal", "home"]
    connectors: []
```
- Things 3 Today & Inbox:
  - `[Work]` Finalize Q4 API rate-limit RFC (due today)
  - `[Personal]` Renew passport online (today)
  - `[Inbox, no area/tag]` "Compare standing desk mats and check office stipend policy" (ambiguous — could be work or personal)
- GitHub signals (`acme-org`):
  - PR #108 "Add retry backoff to webhook worker" (https://github.com/acme-org/api/pull/108) — review requested
