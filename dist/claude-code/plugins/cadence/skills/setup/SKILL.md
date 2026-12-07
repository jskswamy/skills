---
name: setup
description: "Configure cadence contexts, spaces, calendar, and connectors."
when_to_use: "Configure or update cadence contexts, Capacities spaces, calendar provider, and read-only signal connectors in XDG config. Use when setting up cadence for the first time or editing contexts/connectors: 'set up cadence', 'configure cadence', 'add cadence connector'."
disable-model-invocation: true
metadata:
  short-description: "Configure cadence contexts, spaces, calendar, and connectors."
---

# Cadence Setup Skill

Create or update `${XDG_CONFIG_HOME:-$HOME/.config}/cadence/config.yaml`. All personal spaces, accounts, folders, and connector settings live strictly under XDG config — never write personal configuration inside any repository.

Read `../../templates/config-schema.md` (relative to this skill file) for the authoritative schema and defaults.

## Step 1: Detect Existing Config & Local Tools

1. Resolve config path:
   ```bash
   CONFIG_PATH="${XDG_CONFIG_HOME:-$HOME/.config}/cadence/config.yaml"
   ```
   If `CONFIG_PATH` exists, read it and preserve any existing settings the user chooses not to change (reconfiguration mode).

2. Probe available local CLIs (respecting any configured `capacities.cli`, never failing if optional tools are missing):
   ```bash
   CAP_BIN="${CAPACITIES_CLI:-cap}"
   CAP=$(command -v "$CAP_BIN" 2>/dev/null || echo "$HOME/.local/bin/cap")
   [ -x "$CAP" ] && echo "cap: $CAP" || echo "cap: missing"
   for bin in gwscli gh bd; do
     command -v "$bin" >/dev/null 2>&1 && echo "$bin: ok" || echo "$bin: missing"
   done
   ```
   Also check whether `things_*` MCP tools are available in the active harness.

3. Report a concise readiness table (`cap`, `gwscli`, `things_*` MCP, `gh`, `bd`). If `gwscli` is missing, note the official install guide (`dl.google.com/workspace-cli/INSTALL_PROMPT.md`) or a Nix overlay, and continue — missing optional tools never block setup.

## Step 2: Configure Calendar & Global Preferences

Ask the user (pre-filling current values when reconfiguring):
- **Calendar provider:** `gwscli` (default) | `mcp` (ask `mcp_tool_prefix`) | `none`
- **Calendar accounts:** list of `{ id, display_name, default_timeblock }` (if provider != `none`)
- **Timezone:** optional IANA timezone (leave empty to use local OS timezone)
- **Workday hours & buffers:** default `workday_hours: "09:00-18:00"`, `min_focus_block_minutes: 30`, `buffer_minutes: 10`
- **Things 3:** `enabled: true|false` (note if `things_*` MCP tools were detected)

## Step 3: Configure Contexts (e.g., `work`, `personal`)

For each context the user wants to add or edit:
1. **Identity & routing:**
   - `id` (short lowercase slug), `enabled: true|false` (defaults to `true`), and `description` (1-sentence scope used for semantic auto-routing)
   - `routing.calendar_accounts` (matching `calendar.accounts[].id`) and optional `routing.keywords`
2. **Capacities Space:**
   - Ask for `capacities.space` (exact space name used with `cap -s "<space>"`).
   - If `cap` is available, probe object types in that space:
     ```bash
     "$CAP" -s "<space>" types --json 2>&1
     ```
     Let the user optionally map `periodic_types` (`week`, `month`, `quarter`, `year`) to discovered object types (any omitted horizon falls back to `daily-note`).
3. **Things 3 Area (optional):**
   - If `things_*` MCP is available, call `things_find_areas` to list areas; store `things.area` and optional `things.tags`.
4. **Read-Only Signal Connectors:**
   Let the user enable/configure any subset for this context (can always be toggled later):
   - `markdown-dir`: local folder path (`~/...`), `git_backed: true|false`, `extract_actions: true|false`, optional `promote_object_type` (e.g. `Meeting`)
   - `github`: `orgs: []` (empty = all authenticated repos)
   - `beads`: `repos: []` (list of local repo paths)
   - Generic `mcp`: `name`, `read_tools: []` (explicit read-only tool allowlist), `hint`
   - Generic `cli`: `name`, read-only `command`, `hint`

## Step 4: Preview & Confirm Before Writing

1. Show the complete generated YAML for `CONFIG_PATH`.
2. Ask for explicit confirmation before writing.
3. On approval, create the config directory with restrictive permissions, write to a private sibling temp file, and atomically replace `CONFIG_PATH`:
   ```bash
   CONFIG_DIR="$(dirname "$CONFIG_PATH")"
   mkdir -p "$CONFIG_DIR" && chmod 700 "$CONFIG_DIR"
   TMP_CFG="$(mktemp "$CONFIG_DIR/config.yaml.tmp.XXXXXX")"
   chmod 600 "$TMP_CFG"
   # Write validated YAML to "$TMP_CFG" (via non-shell file tool or collision-checked random delimiter)
   mv "$TMP_CFG" "$CONFIG_PATH"
   ```
   Never echo secrets to stdout; remove `"$TMP_CFG"` on error.
4. Report success and remind the user they can re-run `/cadence:setup` anytime to add or toggle contexts and connectors.
