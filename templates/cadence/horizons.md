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

Resolve `CAP` from `capacities.cli` in `config.yaml` (defaulting to `cap` via `PATH` or `$HOME/.local/bin/cap`):
```bash
CAP_BIN="${CAPACITIES_CLI:-cap}"
CAP=$(command -v "$CAP_BIN" 2>/dev/null || echo "$HOME/.local/bin/cap")
```

**Safe stdin payload rule (never use a fixed `<<'EOF'` delimiter):** Write untrusted markdown to a private temp file (`tmpfile=$(mktemp)` with `chmod 600 "$tmpfile"`) via a non-shell file tool (or a collision-checked random delimiter `CADENCE_EOF_<random-hex>` verified absent from the payload), redirect `< "$tmpfile"`, and `rm -f "$tmpfile"` immediately after `cap` exits.

- **Daily Note (`day`) — Capacities-Native Linked Narrative (No Flat Dumps):**
  ```bash
  "$CAP" -s "<space>" daily-note --date YYYY-MM-DD --no-timestamp - < "$tmpfile"
  ```
  - **Never dump** flat Things 3 task checklists or plain-text copies of created objects into a Daily Note (Capacities already attaches created objects to today's date, and Things 3 owns task execution).
  - Keep Daily Notes short and graph-connected (focus theme, key decisions, blockers, linked takeaways):
    - Reference Capacities objects with `[[Object Title]]` (or `[Title](capacities://<spaceId>/<objectId>)`).
    - Tag topics with existing space tags (`#Tag`) so Daily Note blocks surface on Tag pages.
    - Format external PRs, issues, and docs as clickable Markdown links (`[repo#123 — Title](https://...)`).
  - On same-day re-runs, label the appended heading clearly (`## Replan (HH:MM)` or `## EOD Review (HH:MM)`).

- **Periodic Notes (`week`, `month`, `quarter`, `year`) — Exact-Title Search-Before-Create:**
  1. If `periodic_types.<horizon>` is configured for that space, search first and filter JSON results for an **exact title match** (`title == "<period-key>"`) — never append on a loose substring match:
     ```bash
     "$CAP" -s "<space>" search "<period-key>" -t "<type>" --json
     ```
     If multiple exact matches exist, surface them in the confirmation preview for user selection.
  2. **Exact match found:** append to that object so `plan` and `review` update the same period note:
     ```bash
     "$CAP" -s "<space>" append --markdown - "<objectId>" < "$tmpfile"
     ```
  3. **No exact match:** resolve `structureId` via `"$CAP" -s "<space>" types --json` and create (with `title: <period-key>` frontmatter):
     ```bash
     "$CAP" -s "<space>" create -t "<structureId>" --markdown - < "$tmpfile"
     ```
  4. **Type omitted:** fall back to `"$CAP" -s "<space>" daily-note --date <period-start-date> --no-timestamp - < "$tmpfile"`.

- **Object Graduation & Graph Linking (Inbox notes or Meeting summaries → Capacities):**
  Capacities is an object-based second brain — never dump flat unlinked text when matching People, Projects, or Tags exist in the space:
  1. Inspect writable fields (`entity`, `date`, `label`, `boolean`):
     ```bash
     "$CAP" -s "<space>" types "<type>" --json
     ```
  2. Resolve mentioned entities (People, Projects, Tags, Organisations) in the target space via bounded search:
     ```bash
     "$CAP" -s "<space>" search "<name>" --json
     ```
     Include all matched `OBJECT_ID`s (and any proposed new entities or scalar properties like `Date`) in the Confirmation Preview.
  3. On approval, validate, create, then wire entity links and scalar properties:
     ```bash
     "$CAP" -s "<space>" validate --type "<type>" --json < "$tmpfile"
     OBJECT_ID=$("$CAP" -s "<space>" create -t "<structureId>" --markdown - < "$tmpfile")
     "$CAP" -s "<space>" link "$OBJECT_ID" "<propertyKey>" <targetId1> [targetId2...]
     "$CAP" -s "<space>" update "$OBJECT_ID" "<propertyKey>" "<value>"
     ```
  4. When updating a graduated Things 3 item's `note`, record a clickable `capacities://<spaceId>/<objectId>` deep link (or `<title> (<objectId>)` if `spaceId` is unavailable).
