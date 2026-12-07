# Cadence Horizon Profiles & Upsert Rules

## Timezone Rule

Resolve the active timezone once per run: `calendar.timezone` if non-empty, otherwise the local OS timezone (`date +%z` / system TZ). Compute all dates (`YYYY-MM-DD`), ISO weeks (`YYYY-Www`), quarters (`YYYY-Q#`), years (`YYYY`), and `workday_hours` in this timezone. Always pass explicit RFC3339 timezone offsets on Calendar reads and writes.

## Horizon Table

| Horizon | Period Key | Default Window | Capacities Rollup Source | Calendar Role | Capacities Target (per space) |
|---|---|---|---|---|---|
| `day` | `YYYY-MM-DD` | Today (or since context cursor) | Optional yesterday carry-over (`cap -s "<space>" search "<yesterday>"`) | Compute free focus blocks; propose `[cadence]` time blocks | `daily-note --date YYYY-MM-DD` (append) |
| `week` | `YYYY-Www` | Current/next ISO week | Bounded search/list of last 7 days' daily notes | Highlight open deep-work windows; optional focus blocks | Upsert `periodic_types.week` (`YYYY-Www`), fallback Monday `daily-note` |
| `month` | `YYYY-MM` | Current/next month | Month's weekly notes + Things 3 Projects/Someday + Beads epics | High-level milestone check only | Upsert `periodic_types.month` (`YYYY-MM`), fallback 1st-of-month `daily-note` |
| `quarter` | `YYYY-Q#` | Current/next quarter | Quarter's monthly notes + active projects/epics | None | Upsert `periodic_types.quarter` (`YYYY-Q#`), fallback quarter-start `daily-note` |
| `year` | `YYYY` | Current/next year | Year's quarterly notes + Someday/goals | None | Upsert `periodic_types.year` (`YYYY`), fallback Jan 1 `daily-note` |

## Argument Disambiguation (`plan` & `review`)

Arguments: `[horizon] [context]` (both optional; defaults to `day` and all enabled contexts).
- If one argument is given:
  1. Matches `{day, week, month, quarter, year}` → `horizon = arg`, all enabled contexts.
  2. Matches a configured `contexts[].id` → `horizon = day`, `context = arg`.
  3. Otherwise → ask the user to clarify before gathering.

## Capacities Upsert & Idempotency (`cap` CLI)

Discover `cap` via: `CAP=$(command -v cap 2>/dev/null || echo "$HOME/.local/bin/cap")`.

- **Daily Note (`day`):**
  ```bash
  "$CAP" -s "<space>" daily-note --date YYYY-MM-DD --no-timestamp - <<'EOF'
  ## Morning Plan (HH:MM)
  ...
  EOF
  ```
  On same-day re-runs, label the appended heading clearly (`## Replan (HH:MM)` or `## EOD Review (HH:MM)`) so it never looks like a blind duplicate.

- **Periodic Notes (`week`, `month`, `quarter`, `year`) — Search-Before-Create:**
  1. If `periodic_types.<horizon>` is configured for that space, search first:
     ```bash
     "$CAP" -s "<space>" search "<period-key>" -t "<type>" --json
     ```
  2. **Found:** append to the existing object so `plan` and `review` update the same period note:
     ```bash
     "$CAP" -s "<space>" append --markdown - "<objectId>" <<'EOF'
     ...
     EOF
     ```
  3. **Absent:** resolve `structureId` via `"$CAP" -s "<space>" types --json` and create:
     ```bash
     "$CAP" -s "<space>" create -t "<structureId>" --markdown - <<'EOF'
     ---
     title: <period-key>
     ---
     ...
     EOF
     ```
  4. **Type omitted:** fall back to `"$CAP" -s "<space>" daily-note --date <period-start-date> --no-timestamp -`.
