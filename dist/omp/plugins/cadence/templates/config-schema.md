# Cadence Configuration & State Schema

All user-specific settings live strictly under XDG directories — never inside a public skills repository.

## Config File

Path: `${XDG_CONFIG_HOME:-$HOME/.config}/cadence/config.yaml`

If missing, unreadable, or `contexts` is empty: **stop immediately** and instruct the user to run `/skill:cadence-setup`. Never fabricate default spaces or write to unconfigured targets.

```yaml
version: 1

calendar:
  provider: gwscli            # gwscli (default) | mcp | none
  mcp_tool_prefix: ""         # required only when provider == mcp
  timezone: ""                # optional IANA timezone (e.g. "UTC", "America/New_York"); empty = local OS timezone
  workday_hours: "09:00-18:00"
  min_focus_block_minutes: 30
  buffer_minutes: 10          # transition buffer around existing meetings
  accounts:
    - id: primary             # provider profile / calendar ID
      display_name: "Work"    # display-only; routing uses contexts[].routing.calendar_accounts
      default_timeblock: true
    - id: personal
      display_name: "Personal"

things:
  enabled: true               # uses things_* MCP tools when available in active harness

capacities:
  cli: cap                    # discovered via PATH or $HOME/.local/bin/cap

limits:
  max_items_per_connector: 20
  max_markdown_files: 10
  max_file_bytes: 32768
  cli_timeout_seconds: 15

contexts:
  - id: work
    enabled: true             # optional, defaults to true; set false to skip in multi-context runs
    description: "Day-job engineering, meetings, sprints, PRs, and team docs"
    capacities:
      space: "<work-space>"
      periodic_types:         # optional per-horizon object types from `cap -s <space> types --json`
        week: "WeeklyNote"    # falls back to daily-note if omitted
        month: "Month"
        quarter: "Quarter"
        year: "Year"
    things:
      area: "Work"            # optional Things 3 Area filter & write target
      tags: []
    routing:
      calendar_accounts: ["primary"]
      keywords: ["sprint", "standup", "pr", "ticket"]
    connectors:
      - type: markdown-dir
        enabled: true
        path: "~/notes/work-meetings"
        git_backed: true
        extract_actions: true
        promote_object_type: "Meeting"
      - type: github
        enabled: true
        orgs: []              # empty = all repos visible to authenticated `gh` user
      - type: mcp             # generic read-only MCP connector (e.g. jira, confluence, slack, discord)
        name: "jira"
        enabled: false
        read_tools: []        # explicit allowlist of exact read-only MCP tool names (no prefixes)
        hint: "Assigned open issues and recent mentions"

  - id: personal
    enabled: true             # optional, defaults to true
    description: "Personal life, side projects, errands, and learning"
    capacities:
      space: "<personal-space>"
      periodic_types:
        month: "Month"
    things:
      area: "Personal"
      tags: []
    routing:
      calendar_accounts: ["personal"]
      keywords: ["personal", "home", "side-project"]
    connectors:
      - type: beads
        enabled: true
        repos: []             # empty = check cwd only if .beads/ exists, else skip
      - type: github
        enabled: true
        orgs: []
      - type: cli             # generic read-only CLI connector
        name: "custom-tool"
        enabled: false
        command: ""
        hint: ""
```

## State File

Path: `${XDG_STATE_HOME:-$HOME/.local/state}/cadence/state.json`

Cursors are keyed **per skill, horizon, and context** so single-context runs never skip signals in other contexts:

```json
{
  "last_runs": {
    "plan": {
      "day": {
        "work": "2026-12-07T09:00:00+00:00"
      }
    },
    "review": {
      "day": {
        "work": "2026-12-06T18:30:00+00:00"
      }
    }
  }
}
```

- **Update rule:** Advance `last_runs.<skill>.<horizon>.<context_id>` **only after** all approved writes for that context succeed (or after an explicitly confirmed zero-write briefing). Never update on cancel or partial failure.
- **Fallback:** Missing or corrupt `state.json` safely falls back to the horizon's default window.
