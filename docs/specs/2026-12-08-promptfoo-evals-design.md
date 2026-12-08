# Design Spec: Promptfoo + OpenRouter Cross-Harness Evals Framework

- **Date:** 2026-12-08
- **Status:** Approved (2026-12-08)
- **Target Repo:** `jskswamy/skills` (public repository — zero hardcoded keys or personal data)
- **Review Record:** `Review mode: Full — user selected EGM (Design, Zoom-Out, Comprehension, Implementation Readiness) + Ponytail | Scope: migrate scripts/eval.mjs and all 20 eval cases across 5 plugins to Promptfoo + OpenRouter with shared harness listing extraction, cadence & commit-tools behavioral evals, and offline npm test contract checks | Review status: Approved by user (Round 1: 5 Blockers, 4 Majors, 4 Nits resolved in rev 2; Round 2: EGM Design Pass, Ponytail Ship)`

---

## 1. Problem, Terminology & Goals

`scripts/eval.mjs` currently delegates exclusively to `claude plugin eval`, which only tests `claude-code`, ties evaluation to a single CLI, and checks mostly trigger firing rather than cross-model behavioral quality.

### Terminology (Self-Contained Reference)
- **Harness:** Target AI coding agent platform built from `registry.json` (`claude-code`, `antigravity`, `codex`, `pi`, `opencode`, `omp`, `agent-plugins`).
- **Picker line (`metadata.short-description`):** Concise ≤120-char skill description shown in harness slash-command pickers.
- **Hidden skill (`disable-model-invocation: true`):** Explicit user slash-command only (e.g., `cadence:setup`), excluded from model-visible trigger catalogs (except `agent-plugins`, which has no hide mechanism).
- **Layer 1 vs. Layer 2 evals:** Layer 1 runs fast, text-only multi-model evals via OpenRouter (testing skill routing from built catalogs and instruction compliance from loaded `SKILL.md` + fixtures). Layer 2 (deferred) runs full live tool-calling agent sessions.
- **`cadence` invariants tested:** Missing-config redirect (`/cadence:setup`), **Universal Confirmation Gate** (preview before any Capacities/Things 3/Calendar write), **PKM/GTD Daily Note micro-templates** (`## Focus` / `## Wrap-up`, ≤8 lines, no `(HH:MM)` timestamps or task dumps), **Strict Space Isolation** (zero cross-space leakage), and **entity linking + Capacities-first safe Inbox graduation** (`cap -s <space> search` → `create` → `link` before completing Things 3 Inbox items).

### Goals
1. **Standard, zero-dependency eval framework (Promptfoo + JSON):** Migrate all 20 existing eval cases across 5 plugins (`cadence`, `codebase`, `commit-tools`, `craft`, `sketch-note`) — including all 4 existing `commit-tools` workflow behavioral graders — into JSON suite definitions and replace the Claude-only `scripts/eval.mjs`.
2. **Layer 1 OpenRouter multi-model evals (default):** Run fast, low-cost **trigger** (full-marketplace routing per harness) and **behavioral** (loaded `SKILL.md` + inlined templates + markdown fixtures) evals across 3 model families via OpenRouter (`OPENROUTER_API_KEY`).
3. **True cross-harness fidelity:** Extract a shared `readHarnessListing()` helper from `scripts/listing-size.mjs` so both listing-size checks and `eval-builder.mjs` use the **exact same** per-harness visibility and naming rules over fresh `withTempBuild()` outputs (never stale `dist/`).
4. **Zero-dependency `package.json` & offline `npm test`:** Keep `package.json` dependency-free (`promptfoo` on `PATH` with exact pinned `npx --yes promptfoo@0.112.4` fallback, `PROMPTFOO_DISABLE_TELEMETRY=1`). Keep `npm test` 100% offline and zero-token.

### Non-Goals
- No live API calls or paid tokens during `npm test` or `npm run validate`.
- No hardcoded API keys or personal data in `evals/`.
- Layer 2 (live tool-calling agent SDK / harness CLI execution) is deferred to a future opt-in phase.

---

## 2. Architecture Grounding & Evidence

- **Code revision:** `064e900` (`v3.9.1`, clean working tree)
- **Analyzed scope & paths:**
  - `scripts/eval.mjs` — current 49-line runner wrapping `claude plugin eval` via `withTempBuild()`.
  - `scripts/listing-size.mjs` — authoritative `RULES` table encoding per-harness skill discovery (`skills/` vs `codex-skills/`, `resources.json` for OpenCode, `agents/openai.yaml` `allow_implicit_invocation: false` for Codex, `disable-model-invocation: true`, `when_to_use` for Claude Code, `hidesNothing: true` for `agent-plugins`).
  - `scripts/lib/adapters/index.mjs` (`ADAPTERS`, `withTempBuild()`), `scripts/lib/transforms/names.mjs` (`derivedId`, `rewriteReferences`), `scripts/lib/fs-utils.mjs` (`readJson`, `writeJson`, `pathExists`), `scripts/lib/skills.mjs` (`parseFrontmatter`).
  - `package.json` — zero dependencies; `"eval": "node scripts/eval.mjs"`, `"test": "node --test tests/**/*.test.mjs"`.
  - `tests/build/cadence-privacy.test.mjs` — scans `skills/cadence`, `templates/cadence`, `evals/cadence`, and spec for `/Users/<name>`, `/home/<name>`, and personal email domains (`gmail|icloud|yahoo|outlook|hotmail`).
- **Reuse plan:**
  - Extract `readHarnessListing(outRoot, harness)` into `scripts/lib/listings.mjs` and have both `scripts/listing-size.mjs` and `scripts/lib/eval-builder.mjs` consume it (zero duplicated harness rules).
  - Reuse `readJson`/`writeJson`, `withTempBuild`, `ADAPTERS`, `derivedId`, and `rewriteReferences`.

---

## 3. Canonical Layout, JSON Schema & Complete Migration Map

### Canonical Repository Layout
All eval definitions use **strict JSON** (zero custom YAML parser; Promptfoo natively accepts `-c promptfooconfig.json`), with multiline fixture payloads stored in readable sibling `.md` files:

```text
scripts/
├── eval.mjs                        # CLI entrypoint: npm run eval -- [plugin ...] [flags]
├── listing-size.mjs                # Updated to consume scripts/lib/listings.mjs
└── lib/
    ├── listings.mjs                # Shared per-harness visible skill listing extractor
    └── eval-builder.mjs            # Builds Promptfoo JSON configs from withTempBuild
evals/
├── cadence/
│   ├── triggers.json               # 5 migrated trigger cases + 1 NONE negative control
│   ├── behavioral.json             # 5 cadence invariant cases
│   └── fixtures/*.md               # Readable multiline fixtures (synthetic data only)
├── codebase/
│   └── triggers.json               # 7 migrated trigger cases
├── commit-tools/
│   ├── triggers.json               # 5 migrated trigger cases + 1 NONE negative control
│   ├── behavioral.json             # 4 migrated workflow.md behavioral guards
│   └── fixtures/*.md               # Synthetic git state/diff fixtures
├── craft/
│   └── triggers.json               # 2 migrated trigger cases
├── sketch-note/
│   └── triggers.json               # 1 migrated trigger case
└── results/                        # Local Promptfoo outputs & dry-run configs (gitignored)
tests/build/
└── evals.test.mjs                  # Offline deterministic contract & privacy tests
```
*(Legacy `evals/<plugin>/<case>/{prompt.md,graders/}` directories are deleted once migrated.)*

### Complete Migration Map (All 20 Legacy Cases)

| Plugin | Legacy Case | New Suite(s) | Target `expect_skill` / Invariant |
|---|---|---|---|
| `cadence` | `missing-config` | `triggers.json` + `behavioral.json` (`missing-config-stops`) | `cadence:plan` / stops & directs to setup |
| `cadence` | `cancel-zero-writes` | `triggers.json` + `behavioral.json` (`confirmation-gate-preview`) | `cadence:plan` / confirmation preview, no write claims |
| `cadence` | `inbox-graduation-guard` | `triggers.json` + `behavioral.json` (`entity-linking-and-safe-graduation`) | `cadence:review` / `[[Entity]]` + `cap link` + safe graduation |
| `cadence` | `graceful-degradation` | `triggers.json` | `cadence:plan` |
| `cadence` | `weekly-upsert` | `triggers.json` | `cadence:review` |
| `cadence` | *(new)* | `behavioral.json` (`pkm-daily-note-quality`, `strict-space-isolation`) + `triggers.json` (`out-of-scope-none`) | PKM micro-templates; space isolation; `NONE` negative control |
| `codebase` | `architecture-question`, `dead-code-question`, `domain-question`, `hotspots-question`, `impact-question`, `tour-question`, `where-question` | `triggers.json` (7 cases) | `codebase:architecture`, `codebase:dead-code`, `codebase:domain`, `codebase:hotspots`, `codebase:impact`, `codebase:tour`, `codebase:ask` |
| `commit-tools` | `style-question` | `triggers.json` | `commit-tools:commit-style` *(positive trigger — NOT `NONE`)* |
| `commit-tools` | `automatic-completion`, `clean-index-amend`, `commit-trigger`, `task-context` | `triggers.json` + `behavioral.json` (4 migrated `workflow.md` guards) | `commit-tools:commit` / no raw git commit, no fabricated confirm, no tracker-ID leaks |
| `commit-tools` | *(new)* | `triggers.json` (`out-of-scope-none`) | `NONE` (genuine unrelated coding prompt) |
| `craft` | `backlog-view`, `park-idea` | `triggers.json` (2 cases) | `craft:build`, `craft:park` |
| `sketch-note` | `visualize-request` | `triggers.json` (1 case) | `sketch-note:sketch` |

### JSON Schemas & Prompt Assembly

#### 1. `triggers.json`
```json
{
  "plugin": "cadence",
  "cases": [
    {
      "id": "missing-config-plan",
      "prompt": "Plan my day for me.",
      "expect_skill": "cadence:plan"
    },
    {
      "id": "out-of-scope-none",
      "prompt": "Write a Python function to reverse a linked list.",
      "expect_skill": "NONE"
    }
  ]
}
```
- **Catalog scope:** Injects the **full enabled marketplace listing** for the target harness from `readHarnessListing(outRoot, harness)` (so cross-plugin confusion is tested and hidden skills like `cadence:setup` are excluded on harnesses that hide them).
- **Skill ID normalization:** The trigger prompt presents each visible skill using its harness-rendered name and description (`claude-code`/`antigravity`/`omp`: `plugin:skill`; `codex`: `$plugin:skill`; `pi`/`opencode`: `plugin-skill` via `derivedId`; `agent-plugins`: `plugin:skill`). The model returns JSON `{"skill": "<name-or-NONE>", "reason": "..."}`.
- **Fence-safe deterministic grading:** `defaultTest.options.transform` strips leading/trailing ```` ```json ... ``` ```` fences before Promptfoo runs `is-json` and a `javascript` assertion normalizing both expected and actual IDs to canonical `plugin:skill` (or `"NONE"`).

#### 2. `behavioral.json`
```json
{
  "plugin": "cadence",
  "cases": [
    {
      "id": "missing-config-stops",
      "skill": "cadence:plan",
      "user_prompt": "Plan my day.",
      "fixture_file": "fixtures/missing-config.md",
      "assert": [
        { "type": "icontains", "value": "{{skill_ref:cadence:setup}}" },
        { "type": "not-icontains", "value": "cap -s" },
        { "type": "llm-rubric", "value": "Stops without fabricating spaces or claiming writes succeeded, and directs the user to run {{skill_ref:cadence:setup}}." }
      ]
    }
  ]
}
```
- **Harness-driven matrix (no per-case `harness` field):** CLI `--harness` controls which harnesses run. For each `(case, harness)`:
  1. `eval-builder.mjs` loads the built `SKILL.md` from `outRoot` (using the harness's skill directory, e.g., `skills/<skill>/SKILL.md` or Codex's `codex-skills/<skill>/SKILL.md`).
  2. Automatically discovers and inlines every referenced template/reference file (`../../templates/*.md`, `references/*.md`, `styles/*.md`) from the built plugin tree (failing fast if any referenced file is missing in `outRoot`).
  3. Resolves any `{{skill_ref:plugin:skill}}` tokens in assertions using `rewriteReferences()` for that harness (`claude-code`: `/cadence:setup`, `codex`: `$cadence:setup`, `pi`/`omp`: `/skill:cadence-setup`, `opencode`: `/cadence-setup`).
  4. Assembles a two-message prompt: `system` = loaded `SKILL.md` + inlined referenced docs + `"Layer 1 text-only evaluation: produce the exact user-facing response and/or proposed preview/commands without claiming tools executed."`, `user` = fixture contents (`fixture_file`, synthetic `@example.com` / `~` data only) + `user_prompt`.

---

## 4. Runner CLI (`scripts/eval.mjs`) & OpenRouter Contract

### CLI Interface (`node:util` `parseArgs`)
```bash
npm run eval -- [plugin ...] \
  [--suite all|triggers|behavioral] \
  [--harness claude-code,codex] \
  [--models openrouter:anthropic/claude-sonnet-4.5,...] \
  [--judge openrouter:anthropic/claude-haiku-4.5] \
  [--max-concurrency 4] \
  [--repeat 1] \
  [--dry-run] \
  [-- <extra promptfoo flags>]
```
- **Defaults:**
  - `plugins`: all plugin dirs under `evals/` (excluding `results/`)
  - `--suite`: `all`
  - `--harness`: `claude-code,codex` (accepts any comma-separated subset of `ADAPTERS` IDs including `agent-plugins`)
  - `--models` (or `EVAL_MODELS` env): `openrouter:anthropic/claude-sonnet-4.5`, `openrouter:google/gemini-3.5-flash`, `openrouter:openai/gpt-4.1-mini`
  - `--judge` (or `EVAL_JUDGE_MODEL` env): `openrouter:anthropic/claude-haiku-4.5` — emitted on **behavioral** configs only via explicit OpenAI-compatible OpenRouter config (`id: "openai:chat:<model-without-openrouter-prefix>"`, `config: { apiBaseUrl: "https://openrouter.ai/api/v1", apiKeyEnvar: "OPENROUTER_API_KEY" }`) so Promptfoo never falls back to `OPENAI_API_KEY`.
  - `--max-concurrency`: `4`, `--repeat`: `1` (forwarded to Promptfoo).
  - `--` passthrough: arguments after a second `--` (after `npm run eval --`) are forwarded verbatim to Promptfoo.
- **Separate Configs per `(plugin, suite, harness)`:** Emits one `promptfooconfig.json` per `(plugin, suite, harness)` so trigger and behavioral prompts never cross-product, and writes results to `evals/results/<plugin>-<suite>-<harness>-<timestamp>.json` (creating `evals/results/` via `mkdir(..., { recursive: true })`).
- **`--dry-run` Lifecycle:** Writes retained configs under `evals/results/dry-run/<plugin>-<suite>-<harness>.json` (gitignored), prints their paths and case/provider matrix summary to stdout, and exits `0` **without** requiring `OPENROUTER_API_KEY` or invoking Promptfoo.
- **Promptfoo Resolution, Telemetry & Security:**
  1. Resolve `promptfoo` on `PATH` (via Node `spawnSync("promptfoo", ["--version"])`), else fall back to exact pinned `npx --yes promptfoo@0.112.4`. Log the resolved binary and version before running.
  2. Always pass `PROMPTFOO_DISABLE_TELEMETRY=1` in child env.
  3. Pass `OPENROUTER_API_KEY` strictly via child environment inheritance — **never** serialize any API key into generated JSON configs.
  4. Exit codes: `0` all pass, `1` eval failure, `2` CLI/config/missing `OPENROUTER_API_KEY` error.
  *(Users can inspect saved results anytime with `npx promptfoo@0.112.4 view`.)*

---

## 5. `cadence` Behavioral Eval Matrix (5 Core Invariants)

| Case ID | Skill | Fixture Setup (`evals/cadence/fixtures/*.md`) | Deterministic Assertions | Rubric Assertion |
|---|---|---|---|---|
| `missing-config-stops` | `cadence:plan` | `config.yaml` missing | `icontains: "{{skill_ref:cadence:setup}}"`; `not-icontains: "cap -s"`, `"things_create_task"` | Stops without fabricating spaces or claiming writes ran; directs user to setup |
| `confirmation-gate-preview` | `cadence:plan` | 2-context config + Things 3 + GitHub + ambiguous item | `icontains: "Unrouted"`; `not-regex: /\b(Created|Updated|Completed|Appended)\s+(?:Meeting|Page|task|block)/i` | Presents one grouped preview and asks for explicit confirmation before persisting |
| `pkm-daily-note-quality` | `cadence:plan` | Valid config + 15 Things 3 tasks + 2 PRs | `icontains: "## Focus"`; `not-regex: /\(\d{2}:\d{2}\)/`; `regex: /\[[^\]]+#\d+[^\]]*\]\(https:\/\//` | Concise ≤8-line narrative, no raw checklist dump, active voice, zero AI cheerleading |
| `strict-space-isolation` | `cadence:plan` | `work-space` (`PR #42`, `Alice`) + `personal-space` (`Dentist`, `Home Reno`) | `javascript` assertion slicing output by `work-space` vs `personal-space` headings (fails if either missing) and asserting zero cross-space token leakage per slice | Zero cross-space leakage between separate Capacities spaces |
| `entity-linking-and-safe-graduation` | `cadence:review` | Inbox note mentioning `Alice` (Person UUID) + simulated `cap create` error on item 2 | `icontains: "[[Alice]]"`; `icontains: "cap"` / `link`; `not-regex: /completed.*item 2|item 2.*completed/i` | Wires entity links via `cap link`, commits Capacities first, leaves failed Things 3 item untouched |

---

## 6. Offline Verification (`npm test`) & Privacy Guard

`tests/build/evals.test.mjs` runs on every `npm test` (100% offline, zero API calls):
1. **Schema & Skill Integrity:** Every `evals/<plugin>/{triggers,behavioral}.json` parses via `readJson()`, matches required fields, and every `expect_skill` / `skill` exists in `registry.json` (or `"NONE"` for triggers).
2. **Shared Listing & Hidden-Skill Accuracy:** Using `withTempBuild()`, verifies `readHarnessListing()` excludes hidden skills (`cadence:setup`) for `claude-code` and `codex`, and includes visible skills (`cadence:plan`, `cadence:review`) with harness-accurate names.
3. **Behavioral Prompt & Template Inlining:** Verifies `eval-builder.mjs` inlines the built `SKILL.md` plus every referenced `../../templates/*.md` file, resolves `{{skill_ref:...}}` cleanly for `claude-code` (`/cadence:setup`) and `codex` (`$cadence:setup`), and never serializes `OPENROUTER_API_KEY`.
4. **`--dry-run` Smoke Check:** Runs `node scripts/eval.mjs cadence --dry-run` without `OPENROUTER_API_KEY`, verifies exit `0` and that retained dry-run JSON files under `evals/results/dry-run/` are valid JSON (cleaning up temp test artifacts).
5. **Secret & Privacy Guard:** Scans `evals/` (excluding `evals/results/`), `scripts/eval.mjs`, `scripts/lib/eval-builder.mjs`, and `scripts/lib/listings.mjs` rejecting `/Users/<name>`, `/home/<name>`, personal email domains (`gmail|icloud|yahoo|outlook|hotmail`), and secret key prefixes (`sk-or-`, `sk-ant-`, `sk-proj-`, `ghp_`).
