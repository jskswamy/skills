#!/usr/bin/env node
// Usage: npm run eval -- [plugin ...] [--suite all|triggers|behavioral]
//   [--harness claude-code,antigravity] [--models openrouter:...] [--judge openrouter:...]
//   [--max-concurrency 4] [--repeat 1] [--dry-run] [-- <extra promptfoo flags>]
import { spawnSync } from "node:child_process";
import { mkdir, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ADAPTERS, isEnabled, withTempBuild } from "./lib/adapters/index.mjs";
import {
  buildBehavioralConfig,
  buildTriggerConfig,
  DEFAULT_HARNESSES,
  DEFAULT_JUDGE,
  DEFAULT_MODELS,
} from "./lib/eval-builder.mjs";
import { pathExists, readJson, writeJson } from "./lib/fs-utils.mjs";
import { loadRegistry } from "./lib/registry.mjs";

const PROMPTFOO_NPX_PKG = "promptfoo@0.127.0";
const VALID_SUITES = new Set(["all", "triggers", "behavioral"]);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function failCli(message) {
  console.error(`eval: ${message}`);
  process.exit(2);
}

function splitCsv(value) {
  return value
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

function resolvePromptfoo() {
  const local = spawnSync("promptfoo", ["--version"], { encoding: "utf8" });
  if (local.status === 0) {
    const version = (local.stdout || local.stderr || "").trim();
    return { cmd: "promptfoo", prefixArgs: [], label: `promptfoo (${version || "PATH"})` };
  }
  return {
    cmd: "npx",
    prefixArgs: ["--yes", PROMPTFOO_NPX_PKG],
    label: `npx --yes ${PROMPTFOO_NPX_PKG}`,
  };
}

const rawArgs = process.argv.slice(2);
const dashDash = rawArgs.indexOf("--");
const cliArgs = dashDash === -1 ? rawArgs : rawArgs.slice(0, dashDash);
const passthrough = dashDash === -1 ? [] : rawArgs.slice(dashDash + 1);

let parsed;
try {
  parsed = parseArgs({
    args: cliArgs,
    allowPositionals: true,
    options: {
      suite: { type: "string", default: "all" },
      harness: { type: "string", default: DEFAULT_HARNESSES.join(",") },
      models: { type: "string" },
      judge: { type: "string" },
      "max-concurrency": { type: "string", default: "4" },
      repeat: { type: "string", default: "1" },
      "dry-run": { type: "boolean", default: false },
    },
  });
} catch (error) {
  failCli(error.message);
}

const opts = parsed.values;
if (!VALID_SUITES.has(opts.suite)) {
  failCli(`invalid --suite "${opts.suite}" (expected: all, triggers, behavioral)`);
}

const maxConcurrency = Number(opts["max-concurrency"]);
const repeat = Number(opts.repeat);
if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1) {
  failCli(`invalid --max-concurrency "${opts["max-concurrency"]}" (expected positive integer)`);
}
if (!Number.isInteger(repeat) || repeat < 1) {
  failCli(`invalid --repeat "${opts.repeat}" (expected positive integer)`);
}

const adapterById = new Map(ADAPTERS.map((a) => [a.id, a]));
const harnesses = splitCsv(opts.harness);
if (harnesses.length === 0) failCli("--harness must name at least one harness");
for (const h of harnesses) {
  if (!adapterById.has(h)) {
    failCli(`unknown harness "${h}" (valid: ${[...adapterById.keys()].join(", ")})`);
  }
}

const models = opts.models
  ? splitCsv(opts.models)
  : process.env.EVAL_MODELS
    ? splitCsv(process.env.EVAL_MODELS)
    : DEFAULT_MODELS;
if (models.length === 0) failCli("--models must name at least one model");

const judge = opts.judge || process.env.EVAL_JUDGE_MODEL || DEFAULT_JUDGE;
const dryRun = opts["dry-run"];

const evalsRoot = join(repoRoot, "evals");
const available = (await readdir(evalsRoot, { withFileTypes: true }))
  .filter((e) => e.isDirectory() && e.name !== "results")
  .map((e) => e.name)
  .sort();

const plugins = parsed.positionals.length > 0 ? parsed.positionals : available;
for (const plugin of plugins) {
  if (!available.includes(plugin)) {
    failCli(`no evals/${plugin} (have: ${available.join(", ")})`);
  }
}

if (!dryRun && !process.env.OPENROUTER_API_KEY) {
  failCli("OPENROUTER_API_KEY is required (or pass --dry-run to generate configs offline)");
}

const suiteNames = opts.suite === "all" ? ["triggers", "behavioral"] : [opts.suite];
const registry = await loadRegistry(join(repoRoot, "registry.json"));
const pluginByName = new Map(registry.plugins.map((p) => [p.name, p]));
const selectedAdapters = harnesses.map((h) => adapterById.get(h));

let runner = null;
if (!dryRun) {
  runner = resolvePromptfoo();
  console.log(`eval: using ${runner.label}`);
}

const resultsDir = join(evalsRoot, "results");
const dryRunDir = join(resultsDir, "dry-run");
await mkdir(dryRun ? dryRunDir : resultsDir, { recursive: true });

let planned = 0;
let failed = false;

try {
  await withTempBuild({ repoRoot, registry, adapters: selectedAdapters }, async ({ outRoot }) => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");

    for (const plugin of plugins) {
      const pluginEntry = pluginByName.get(plugin);
      if (!pluginEntry) failCli(`plugin "${plugin}" not found in registry.json`);
      const suiteDir = join(evalsRoot, plugin);

      for (const suiteName of suiteNames) {
        const suiteFile = join(suiteDir, `${suiteName}.json`);
        if (!(await pathExists(suiteFile))) continue;
        const suite = await readJson(suiteFile);

        for (const harness of harnesses) {
          if (!isEnabled(pluginEntry, harness)) continue;

          const config =
            suiteName === "triggers"
              ? await buildTriggerConfig({ outRoot, harness, suite, models })
              : await buildBehavioralConfig({ repoRoot, outRoot, harness, suite, suiteDir, registry, models, judge });

          planned += 1;

          if (dryRun) {
            const outPath = join(dryRunDir, `${plugin}-${suiteName}-${harness}.json`);
            await writeJson(outPath, config);
            console.log(
              `[dry-run] ${outPath} (${config.tests.length} cases x ${config.providers.length} providers)`,
            );
            continue;
          }

          const cfgPath = join(outRoot, `promptfoo-${plugin}-${suiteName}-${harness}.json`);
          const outPath = join(resultsDir, `${plugin}-${suiteName}-${harness}-${timestamp}.json`);
          await writeJson(cfgPath, config);

          console.log(`\n==> ${plugin} ${suiteName} [${harness}] (${config.tests.length} cases x ${config.providers.length} providers)`);
          const res = spawnSync(
            runner.cmd,
            [
              ...runner.prefixArgs,
              "eval",
              "-c",
              cfgPath,
              "-o",
              outPath,
              "--max-concurrency",
              String(maxConcurrency),
              "--repeat",
              String(repeat),
              ...passthrough,
            ],
            {
              cwd: repoRoot,
              stdio: "inherit",
              env: { ...process.env, PROMPTFOO_DISABLE_TELEMETRY: "1", npm_config_loglevel: "error" },
            },
          );
          if (res.error) {
            console.error(`eval: failed to launch ${runner.cmd}: ${res.error.message}`);
            process.exit(2);
          }
          if (res.status !== 0) failed = true;
        }
      }
    }
  });
} catch (error) {
  failCli(error.message);
}

if (planned === 0) {
  console.log("eval: no matching suites found");
}

process.exit(failed ? 1 : 0);
