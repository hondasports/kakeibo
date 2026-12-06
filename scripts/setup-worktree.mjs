#!/usr/bin/env node
/**
 * task worktreeを作った直後のセットアップを1コマンドで行い、最後に編集前preflightを流す。
 * 手順の意味は docs/development-process.md の「Worktree作成時セットアップ」。
 *
 * 使い方（worktree rootで）: pnpm run setup:worktree
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Builds the ordered setup steps. mise and indexion are optional tools: a missing
 * one is skipped instead of failing, as the setup document allows.
 */
export function planSetupSteps({ hasMise, hasIndexion }) {
  return [
    ...(hasMise ? [{ label: "mise install", command: "mise", args: ["install"] }] : []),
    { label: "pnpm install", command: "pnpm", args: ["install"] },
    { label: "git hooks", command: "pnpm", args: ["exec", "husky"] },
    {
      label: ".env.local",
      command: "pnpm",
      args: ["run", "e2e:env-sync", "--", "--copy-only"],
    },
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

function commandExists(name) {
  return spawnSync("sh", ["-c", `command -v ${name}`], { stdio: "ignore" }).status === 0;
}

export function runSetup({ cwd = repoRoot } = {}) {
  const steps = planSetupSteps({
    hasMise: commandExists("mise"),
    hasIndexion: commandExists("indexion"),
  });
  for (const step of steps) {
    console.log(`[setup:worktree] ${step.label}`);
    const result = spawnSync(step.command, step.args, { cwd, stdio: "inherit" });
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
