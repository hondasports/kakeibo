#!/usr/bin/env node
/**
 * task worktreeを作った直後のセットアップを1コマンドで行い、最後に編集前preflightを流す。
 * 手順の意味は docs/development-process.md の「Worktree作成時セットアップ」。
 *
 * 使い方（worktree rootで）: pnpm run setup:worktree
 */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parseWorktreeList } from "./check-task-worktree.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Decides whether `e2e:env-sync --copy-only` can find a canonical .env.local
 * (scripts/sync-e2e-env.mjs). .env.local is a precondition of the dev server and
 * local E2E, not of editing, so a checkout without any source (a fresh clone, a
 * cloud agent sandbox) skips the copy instead of failing the whole setup. An
 * explicit KAKEIBO_E2E_ENV_CANONICAL is always synced so that a wrong path fails.
 */
export function decideEnvSync({ canonicalOverride, worktrees, exists }) {
  if (canonicalOverride) return { sync: true };
  const preview = worktrees.find((entry) => entry.branch === "preview");
  if (!preview) return { sync: false, reason: "preview worktree が無い" };
  const sources = [preview.path, worktrees[0]?.path].filter(Boolean);
  if (sources.some((dir) => exists(path.join(dir, ".env.local")))) return { sync: true };
  return { sync: false, reason: "preview worktree にも clone 元にも .env.local が無い" };
}

/**
 * Builds the ordered setup steps. mise and indexion are optional tools: a missing
 * one is skipped instead of failing, as the setup document allows.
 */
export function planSetupSteps({ hasMise, hasIndexion, syncEnv = true }) {
  return [
    ...(hasMise ? [{ label: "mise install", command: "mise", args: ["install"] }] : []),
    { label: "pnpm install", command: "pnpm", args: ["install"] },
    { label: "git hooks", command: "pnpm", args: ["exec", "husky"] },
    ...(syncEnv
      ? [
          {
            label: ".env.local",
            command: "pnpm",
            args: ["run", "e2e:env-sync", "--", "--copy-only"],
          },
        ]
      : []),
    ...(hasIndexion
      ? [{ label: "indexion digest", command: "indexion", args: ["digest", "build", "."] }]
      : []),
    {
      label: "preflight",
      command: process.execPath,
      args: ["scripts/check-task-worktree.mjs", "--require-clean"],
    },
  ];
}

/**
 * pnpm / mise are .cmd shims on Windows and need a shell (same as
 * scripts/ensure-line-integration-mode.mjs). Node itself is started directly so
 * that a path with spaces is not split by the shell.
 */
export function spawnOptionsFor(step, platform = process.platform) {
  return { shell: platform === "win32" && step.command !== process.execPath };
}

function commandExists(name) {
  return spawnSync("sh", ["-c", `command -v ${name}`], { stdio: "ignore" }).status === 0;
}

export function runSetup({ cwd = repoRoot } = {}) {
  const envDecision = decideEnvSync({
    canonicalOverride: process.env.KAKEIBO_E2E_ENV_CANONICAL,
    worktrees: parseWorktreeList(
      execFileSync("git", ["worktree", "list", "--porcelain"], { cwd, encoding: "utf8" }),
    ),
    exists: existsSync,
  });
  if (!envDecision.sync) {
    console.warn(
      `[setup:worktree] .env.local: skip（${envDecision.reason}）。` +
        "devサーバー・ローカルE2Eの前に skills/local-dev-env の手順で用意する",
    );
  }
  const steps = planSetupSteps({
    hasMise: commandExists("mise"),
    hasIndexion: commandExists("indexion"),
    syncEnv: envDecision.sync,
  });
  for (const step of steps) {
    console.log(`[setup:worktree] ${step.label}`);
    const result = spawnSync(step.command, step.args, {
      cwd,
      stdio: "inherit",
      ...spawnOptionsFor(step),
    });
    if (result.status !== 0) {
      console.error(`SETUP_WORKTREE status: FAIL step=${step.label} exit=${result.status}`);
      return result.status || 1;
    }
  }
  console.log("SETUP_WORKTREE status: PASS");
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runSetup();
}
