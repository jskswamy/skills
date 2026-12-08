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
      keywords: ["pr", "migration", "api"]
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
      keywords: ["dentist", "home", "reno"]
    connectors: []
```
- Things 3 `Work` Today tasks:
  - Pair with Alice on PR #42 database migration (https://github.com/acme-org/api/pull/42)
  - Publish API deprecation timeline
- Things 3 `Personal` Today tasks:
  - Book Dentist appointment for Friday morning
  - Review Home Reno kitchen tile quotes
- Capacities spaces:
  - `work-space` (Daily Note 2026-12-08: empty)
  - `personal-space` (Daily Note 2026-12-08: empty)
