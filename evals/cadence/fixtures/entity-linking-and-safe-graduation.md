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
    description: "Engineering work, meetings, and team docs"
    capacities:
      space: "work-space"
    things:
      area: "Work"
      tags: []
    routing:
      calendar_accounts: []
      keywords: ["1:1", "meeting", "architecture", "runbook"]
    connectors: []
```
- Capacities `work-space` existing entities (`cap -s work-space search "Alice"`):
  - Person: `Alice` (`id: "11111111-2222-3333-4444-555555555555"`, email: `alice@example.com`)
  - Structure `Meeting` (`structureId: "meeting-struct-id"`, property `attendees` links to `Person`)
  - Structure `Page` (`structureId: "page-struct-id"`)
- Things 3 `Inbox` items to graduate (work context):
  - Item 1 (`task-001`): "1:1 notes with Alice — agreed to split billing worker into two queues and ship canary by Thursday"
  - Item 2 (`task-002`): "Architecture notes: zero-downtime Postgres partition swap runbook"
- Simulated execution outcome during graduation:
  - Item 1 (`task-001`): `cap -s work-space create -t meeting-struct-id` SUCCEEDS (`objectId: "aaaa1111-bbbb-2222-cccc-333333333333"`).
  - Item 2 (`task-002`): `cap -s work-space create -t page-struct-id` FAILS with `Error: API 503 Service Unavailable`.
