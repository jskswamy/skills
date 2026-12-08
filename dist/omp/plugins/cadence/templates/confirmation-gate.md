# Cadence Auto-Routing & Universal Confirmation Gate

## Automatic Context Routing (No Silent Cross-Space Leaks)

Route items from shared sources (Things 3 Inbox, shared calendar, multi-context runs) in priority order:
1. **Connector ownership:** Items from a context's own connector route directly to that context.
2. **Things 3 Area / Tag:** Matches `contexts[].things.area` or `tags`.
3. **Calendar account:** Matches `contexts[].routing.calendar_accounts` (single source of truth).
4. **Semantic / keyword:** Matches `contexts[].routing.keywords` or `contexts[].description`.
5. **Unmatched or multi-match ambiguity:** **Never silently default** a potentially confidential item into another space. Place it under **`Unrouted — pick context`** in the preview so the user assigns its space before any write.
6. **Strict Space Isolation:** Never mix items, people, projects, or tags from different contexts into the same Capacities space's Daily or Periodic Note.

## Universal Confirmation Gate (Hard Invariant)

**Zero writes to Capacities, Things 3, or Google Calendar may execute before explicit user confirmation.**

Present one concise, scannable grouped preview:
1. **Capacity & Connector Status** — real focus hours available + 1-line summary of skipped/truncated connectors.
2. **Capacities Writes (grouped by Space)** — target `-s "<space>"`, operation (`daily-note append` / `upsert <type> <period-key>` / `create <type>`), **proposed entity links & properties** (`Attendees`, `Date`, `Projects`, `Tags`, with resolved IDs), and exact markdown preview.
3. **Things 3 Writes** — new tasks (Area, When, Deadline), rescheduled overflows, and Inbox graduations (explicitly noting: *Inbox item completes only after Capacities save succeeds*).
4. **Google Calendar Time Blocks** — date, start–end with timezone, `[cadence]` title, and target calendar account.
5. **Unrouted Items** (if any) & **Explicitly Cut / Deferred Items** (what does not fit real capacity).

User response options:
- **Approve all**
- **Approve selectively** (by target or item number)
- **Edit / reroute** any item (re-show affected preview if changed materially)
- **Cancel** → 0 writes, `state.json` untouched

## Deterministic Commit Order & Post-Commit Ledger

Execute approved writes in strict order:
1. **Capacities writes first** — run `cap -s "<space>" validate` (for typed objects), `cap -s "<space>" create|append|daily-note`, and any approved `cap -s "<space>" link` / `update` calls; verify exit code `0` and capture `OBJECT_ID`.
2. **Things 3 writes second** — for Inbox graduations, **only** call `things_edit_item(completed: true)` for items whose Step 1 Capacities write succeeded. If Capacities save failed, leave the Things 3 Inbox item untouched.
3. **Google Calendar time blocks third** — create approved `[cadence]` events with explicit timezone offsets.
4. **Update `state.json` cursors** — advance `last_runs.<skill>.<horizon>.<context_id>` **only** for contexts whose approved writes all succeeded (or confirmed zero-write runs).
5. **Print Post-Commit Ledger:**
   - `Succeeded:` item list with IDs / object titles / calendar slots
   - `Failed:` item list with exact error and safe retry note
   - `Skipped:` unapproved or degraded items
