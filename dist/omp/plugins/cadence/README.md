# Cadence Plugin

Cross-harness personal planning and review plugin for `jskswamy/skills`. Brings calendar-anchored capacity planning, read-only signal gathering, automatic context routing, Things 3 execution, and multi-space Capacities periodic notes into a zero-sync, human-in-the-loop workflow.

## Skills

- `/skill:cadence-setup` — Interactive setup and reconfiguration of `${XDG_CONFIG_HOME:-$HOME/.config}/cadence/config.yaml` (hidden from model auto-invocation).
- `/cadence:plan [day|week|month|quarter|year] [context]` — Forward-looking planning (defaults to `day`, all enabled contexts). Checks Google Calendar free blocks, gathers enabled read-only signals, auto-routes by context, and previews all proposed writes before persisting.
- `/cadence:review [day|week|month|quarter|year] [context]` — Backward-looking reflection & cleanup (defaults to `day` / EOD, all enabled contexts). Sweeps local meeting notes, graduates non-actionable Things 3 Inbox items into Capacities objects safely, rolls unfinished tasks, and writes per-space reflections behind the same confirmation gate.

## Key Invariants

- **Zero automatic sync:** Every write to Capacities, Things 3, and Google Calendar happens only after explicit user confirmation in one grouped preview.
- **Public-repo privacy:** All personal spaces, accounts, folders, and connector settings live strictly in `${XDG_CONFIG_HOME:-$HOME/.config}/cadence/config.yaml` (and run cursors in `${XDG_STATE_HOME:-$HOME/.local/state}/cadence/state.json`).
- **Graceful degradation:** Missing or unauthenticated CLIs/MCPs are skipped with a 1-line status note instead of aborting your run.

## Harness Support

See `docs/command-skill-map.md` for full invocation forms across harnesses.

| Harness | `plan` / `review` | Hidden `setup` |
|---|---|---|
| Claude Code | `/cadence:plan`, `/cadence:review` | `/skill:cadence-setup` |
| Antigravity | `/cadence:plan`, `/cadence:review` | `/skill:cadence-setup` |
| OpenCode | `/cadence-plan`, `/cadence-review` | `/cadence-setup` (`autoinvoke: false`) |
| omp | `/cadence:plan`, `/cadence:review` | `/skill:cadence-setup` |
| Codex | `$cadence-plan`, `$cadence-review` | `$cadence-setup` (hidden via `agents/openai.yaml`) |
| Pi | `/cadence-plan`, `/cadence-review` | `/skill:cadence-setup` |
| Agent Plugins | Portable skills | Portable skill |

## Relationship to Sibling Plugins

- **`jot-capture`**: Best for deep single-item URL/article/book capture into your configured `jot` backend. `cadence` writes directly via `cap -s <space>` for multi-space batch operations inside its Confirmation Gate.
- **`craft` / `beads`**: `cadence` reads `bd ready` / `in_progress` issues as a read-only personal signal connector.
