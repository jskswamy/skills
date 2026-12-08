# Cadence Horizon Profiles, Micro-Templates & Upsert Rules

## Timezone Rule

Resolve the active timezone once per run: `calendar.timezone` if non-empty, otherwise the local OS timezone (`date +%z` / system TZ). Compute all dates (`YYYY-MM-DD`), ISO weeks (`YYYY-Www`), quarters (`YYYY-Q#`), years (`YYYY`), and `workday_hours` in this timezone.

## 3-Tool Ownership & Chat vs. PKM Boundary

Each tool owns one job — never mirror state across tools:
- **Things 3:** All atomic actions, deadlines, `#waiting-for`, and raw Inbox capture.
- **Google Calendar:** Hard landscape + **1–2 coarse `[cadence]` theme/project focus blocks/day** (never granular per-task checkbox mirrors).
- **Capacities:** Context, intent, decisions, insights, and networked memory — **never** Things 3 checklists, calendar schedules/focus-hour math, connector status logs, "Created today:" inventories (Capacities already attaches created objects to today's date), or footer tag dumps. Keep telemetry in the chat preview only.

## Horizon Table & Abstraction Ladder

Never concatenate lower-horizon bullets. Each horizon steps up one level of abstraction on its shared `<period-key>` object:

| Horizon | Period Key | Default Window | Rollup Source | Plan Bookend | Review Bookend | Capacities Target (per space) |
|---|---|---|---|---|---|---|
| `day` | `YYYY-MM-DD` | Today (or cursor) | Optional yesterday carry-over | `## Focus` | `## Wrap-up` | `daily-note --date YYYY-MM-DD` (append) |
| `week` | `YYYY-Www` | Current/next ISO week | Last 7 days' daily notes + Things 3 Projects | `## Bets for the week` | `## Week in review` | Upsert `periodic_types.week`, fallback Monday `daily-note` |
| `month` | `YYYY-MM` | Current/next month | Weekly notes + Things 3 Projects/Someday + Beads epics | `## Priorities` | `## Monthly synthesis` | Upsert `periodic_types.month`, fallback 1st `daily-note` |
| `quarter` | `YYYY-Q#` | Current/next quarter | Monthly notes + active projects/epics | `## Quarterly bets` | `## Quarterly retro` | Upsert `periodic_types.quarter`, fallback quarter-start `daily-note` |
| `year` | `YYYY` | Current/next year | Quarterly notes + Someday/goals | `## Themes` | `## Year in review` | Upsert `periodic_types.year`, fallback Jan 1 `daily-note` |

## Argument Disambiguation (`plan` & `review`)

Arguments: `[horizon] [context]` (both optional; defaults to `day` and all enabled contexts).
- Single arg matching `{day, week, month, quarter, year}` → `horizon = arg`, all enabled contexts.
- Single arg matching a configured `contexts[].id` → `horizon = day`, `context = arg`.
- Otherwise → ask the user to clarify before gathering.

## Editorial & Graph-Linking Rules (Apply to Every Draft)

1. **Why over what, decisions over activity.** Skip routine work logs ("attended sync", "reviewed 4 PRs"). Record what *changed*, what was *decided and why*, and what remains *unresolved*.
2. **Hard length ceilings & quiet-space rule.** Daily note sections: <= 8 lines. Periodic sections: <= 15 lines per `plan`/`review` pass. Graduated objects: <= 12 lines (unless preserving a multi-decision design review). Omit empty subsections (never write "None"). If a space has no meaningful focus, decision, or shift for the day, **skip writing** to that space's Daily Note (`Skipped — no signal` in preview).
3. **Active voice, zero AI cheerleading.** Write like a sharp engineer leaving a note for future-you ("Cut [[Project X]] scope to unblock launch", not "Made solid progress aligning stakeholders"). Ban filler openers ("Today was productive", "Key highlights include").
4. **Resolve entities before drafting *any* note.** Run bounded `cap -s "<space>" search "<name>" --json` for mentioned People, Projects, Pages, and existing Tags so every inline `[[Object Title]]` (or `[Title](capacities://<spaceId>/<objectId>)`) and inline `#Tag` resolves to a real entity. Never invent tags ad hoc or dump footer tag lists. Use clickable Markdown links (`[repo#123 — Title](url)`) for load-bearing external PRs/docs only.
5. **Topic-first evergreen titles & zero duplicate metadata.** Never name graduated objects `Meeting notes YYYY-MM-DD` or raw Inbox scraps (`look into X`). Use `<Topic> — <Decision or Focus>` for Meetings and crisp noun phrases for Pages. On typed objects, **never repeat** `Date`, `Attendees`, `Projects`, or `Tags` in the markdown body when they are set via `cap link` / `update`.
6. **Strict Space Isolation.** Never mention, link, or cross-reference items, people, projects, or tags from one context/space inside another space's Daily or Periodic Note. Keep each space's notes 100% scoped to its own domain.

## Note Micro-Templates

### Daily Note (`day`) — Natural Headings, No `(HH:MM)` Timestamps
- **Plan (`## Focus`):**
  ```markdown
  ## Focus
  **Theme:** <1-sentence north star linking [[Project]]>
  - **Lock in:** <1–3 outcomes that make today a win, with [[Object]] / [PR](url) links>
  - **Watch / Open:** <1 line on key blocker, decision, or cut>
  ```
- **Same-day replan (`## Midday shift` — delta only, 2–3 lines):**
  ```markdown
  ## Midday shift
  - **Changed:** <what shifted the plan and why>
  - **New bar:** <1–2 revised outcomes>
  ```
- **Review (`## Wrap-up`):**
  ```markdown
  ## Wrap-up
  - **Moved:** <1–3 concrete shifts or shipped outcomes — skip chores>
  - **Decided:** <decision + 1-clause rationale, linked to [[Object]] / [[Person]] and inline #Tag>
  - **Open / Carry:** <unresolved thread or open question for tomorrow>
  ```

### Periodic Notes (`week` | `month` | `quarter` | `year`)
- **`week`:** Plan = `## Bets for the week` (2–4 outcomes + key protected window). Review = `## Week in review` (Moved vs. Stalled by `[[Project]]`, key decisions, open threads with owners, stalled Things 3 Projects, next-week calendar crunch).
- **`month`:** Plan = `## Priorities` (3–4 milestones + 1–2 explicit cuts). Review = `## Monthly synthesis` (Arc, key decisions/pivots, wins worth remembering, **Evergreen `[[Page]]` candidates**, drag/pruned projects).
- **`quarter`:** Plan = `## Quarterly bets` (2–3 bets + non-goals). Review = `## Quarterly retro` (Headline, bets landed vs. missed, durable decisions, Stop Doing).
- **`year`:** Plan = `## Themes` (2–3 themes + flagship outcomes). Review = `## Year in review` (Narrative arc, inflection points, what compounded, leave behind).

### Graduated Objects (`Meeting` & Evergreen `Page`)
- **`Meeting` (`<Topic> — <Decision or Focus>`):** 1–2 line **TL;DR**, `### Decisions` (decision + rationale), `### Open questions` (with `[[Person]]` owner), `### Waiting on` (others' commitments; your own go to Things 3). Omit empty subsections.
- **`Page` (evergreen noun phrase):** 1–2 line **Core idea**, 2–5 distilled bullets with `[[Related Object]]` / `[Source](url)`, optional **Apply to** `[[Project]]`.

## Capacities Upsert & Entity-Linking Mechanics (`cap` CLI)

Resolve `CAP` from `capacities.cli` in `config.yaml` (defaulting to `cap` via `PATH` or `$HOME/.local/bin/cap`):
```bash
CAP_BIN="${CAPACITIES_CLI:-cap}"
CAP=$(command -v "$CAP_BIN" 2>/dev/null || echo "$HOME/.local/bin/cap")
```

**Safe stdin payload rule (never use a fixed `<<'EOF'` delimiter):** Write untrusted markdown to a private temp file (`tmpfile=$(mktemp)` with `chmod 600 "$tmpfile"`) via a non-shell file tool (or a collision-checked random delimiter `CADENCE_EOF_<random-hex>` verified absent from the payload), redirect `< "$tmpfile"`, and `rm -f "$tmpfile"` immediately after `cap` exits.

- **Daily Note (`day`):**
  ```bash
  "$CAP" -s "<space>" daily-note --date YYYY-MM-DD --no-timestamp - < "$tmpfile"
  ```
- **Periodic Notes (`week`+) — Exact-Title Search-Before-Create:**
  1. If `periodic_types.<horizon>` is configured, search first and filter JSON results for an **exact title match** (`title == "<period-key>"`) — never append on a loose substring match:
     ```bash
     "$CAP" -s "<space>" search "<period-key>" -t "<type>" --json
     ```
     If multiple exact matches exist, surface them in the confirmation preview for user selection.
  2. **Exact match found:** `"$CAP" -s "<space>" append --markdown - "<objectId>" < "$tmpfile"`
  3. **No exact match:** resolve `structureId` via `"$CAP" -s "<space>" types --json` and create (`title: <period-key>`): `"$CAP" -s "<space>" create -t "<structureId>" --markdown - < "$tmpfile"` (plus `cap link` to active `[[Project]]`/`[[Goal]]` entities if supported).
  4. **Type omitted:** fall back to `"$CAP" -s "<space>" daily-note --date <period-start-date> --no-timestamp - < "$tmpfile"`.
- **Object Graduation & Graph Linking (Search-Before-Create):**
  1. For evergreen `Page` notes, search `"$CAP" -s "<space>" search "<topic>" --json` first — if a matching evergreen page already exists, propose `cap append` instead of creating a duplicate orphan.
  2. Inspect writable fields (`"$CAP" -s "<space>" types "<type>" --json`) and resolve mentioned People/Projects/Tags via `cap search`.
  3. On approval, validate, create, and wire links/properties:
     ```bash
     "$CAP" -s "<space>" validate --type "<type>" --json < "$tmpfile"
     OBJECT_ID=$("$CAP" -s "<space>" create -t "<structureId>" --markdown - < "$tmpfile")
     "$CAP" -s "<space>" link "$OBJECT_ID" "<propertyKey>" <targetId1> [targetId2...]
     "$CAP" -s "<space>" update "$OBJECT_ID" "<propertyKey>" "<value>"
     ```
  4. In a graduated Things 3 item's `note`, record a clickable `capacities://<spaceId>/<objectId>` deep link (or `<title> (<objectId>)` if `spaceId` is unavailable).
