# Cadence Plugin

Cross-harness personal planning and review plugin for `jskswamy/skills`. Brings calendar-anchored capacity planning, read-only signal gathering, automatic context routing, Things 3 execution, and multi-space Capacities periodic notes into a zero-sync, human-in-the-loop workflow.

## Skills

- `/cadence:setup` — Interactive setup and reconfiguration of `${XDG_CONFIG_HOME:-$HOME/.config}/cadence/config.yaml` (hidden from model auto-invocation).

## Key Invariants

- **Zero automatic sync:** Every write to Capacities, Things 3, and Google Calendar happens only after explicit user confirmation in one grouped preview.
- **Public-repo privacy:** All personal spaces, accounts, folders, and connector settings live strictly in `${XDG_CONFIG_HOME:-$HOME/.config}/cadence/config.yaml` (and run cursors in `${XDG_STATE_HOME:-$HOME/.local/state}/cadence/state.json`).
- **Graceful degradation:** Missing or unauthenticated CLIs/MCPs are skipped with a 1-line status note instead of aborting your run.

## Harness Support

See `docs/command-skill-map.md` for full invocation forms across harnesses.

| Harness | Hidden `setup` |
|---|---|
| Claude Code | `/cadence:setup` |
| Antigravity | `/cadence:setup` |
| OpenCode | `/cadence-setup` (`autoinvoke: false`) |
| omp | `/skill:cadence-setup` |
| Codex | `$cadence:setup` (hidden via `agents/openai.yaml`) |
| Pi | `/skill:cadence-setup` |
| Agent Plugins | Portable skill |

## Relationship to Sibling Plugins

- **`jot:capture`**: Best for deep single-item URL/article/book capture into your configured `jot` backend. `cadence` writes directly via `cap -s <space>` for multi-space batch operations inside its Confirmation Gate.
- **`craft` / `beads`**: `cadence` reads `bd ready` / `in_progress` issues as a read-only personal signal connector.
