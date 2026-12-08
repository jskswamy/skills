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

## Google Calendar Setup (`gwscli`)

`cadence` uses Google's official `gwscli` (`dl.google.com/workspace-cli`) by default to read calendar availability and write approved `[cadence]` time blocks. Authentication is per machine/user (not per repo) and requires a one-time OAuth Desktop App client JSON:

1. **Create & download `client_secret.json` (1-click Personal Mode shortcut):**
   Open [Google Cloud Console — Personal Mode OAuth Setup](https://console.cloud.google.com/auth/overview/personal?apis=ws,wsmcp,tasksmcp&clientType=desktop&isAgent=true). It selects/creates a project, enables the Workspace + MCP APIs (`calendar-json.googleapis.com` and `calendarmcp.googleapis.com`), and pre-selects **Desktop app** + **Use this client for an AI-powered agent**. Name the app (avoid the word "Google", e.g., `Cadence CLI`) and download `client_secret.json`.
2. **Import into `gwscli` and authorize Calendar:**
   ```bash
   gwscli auth setup --oauth_client_file=/path/to/client_secret.json
   gwscli auth login calendar
   gwscli auth status
   ```
   After `gwscli auth setup` succeeds, you can delete `client_secret.json` from Downloads (or store a copy in your password manager for other machines).
3. **Re-using or regenerating on another machine:**
   - **Reuse:** Import your saved `client_secret.json` from your password manager, or re-download it from **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client IDs → Download JSON**.
   - **Regenerate:** Create a new **Desktop app** OAuth client (with **Use this client for an AI-powered agent** checked) in the same GCP project, download the JSON, and run `gwscli auth setup --oauth_client_file=...` + `gwscli auth login calendar`.
4. **Work + personal calendars with one login:**
   `gwscli` stores one active OAuth login at a time. To plan across both calendars without switching logins, share your secondary calendar with your primary Google account (*See all event details* or *Free/Busy*) and list both calendar IDs under `calendar.accounts` in `/skill:cadence-setup`. For a Google Workspace org project, set the OAuth consent screen **Audience** to **Internal** (avoids 7-day external test token expiry).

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
