#!/usr/bin/env node
/**
 * マージ済みworktreeの片付け候補を判定し、`--apply` で消す。
 * 判定条件の正本はこのscript。使い所は skills/workspace-preflight/references/cleanup.md。
 *
 * 使い方:
 *   node scripts/cleanup-worktrees.mjs [--path <worktree>]... [--apply [--delete-branch]]
 *
 * 候補ごとに1行 `<path> (<branch>) => ELIGIBLE` か `<path> (<branch>) => KEEP: <理由>` を出す。
 * 既定は判定だけで、何も削除しない。
 *   --path <worktree>  対象を絞る（複数可）。clone元と preview/main のworktreeは指定しても残す
 *   --apply            ELIGIBLE だけを `git worktree remove` で消す（--force は使わない）
 *   --delete-branch    --apply と併用。消したworktreeのローカルbranchを `git branch -d` で消す
 * リモートbranchは消さない。`.env.local` の正本は docs/development-process.md の決め方に従う。
 *
 * 終了コード: 0 判定・削除が全て想定どおり / 1 PRの照合・削除・削除後の確認の失敗、引数エラー
 * （`KEEP: 未確認` は想定内の判定なので、それだけでは1にしない）
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROTECTED_BRANCHES = new Set(["main", "preview"]);

// 消えても setup や作業で作り直せる ignored のエントリ。これ以外はローカルデータとして要判断にする。
const REGENERABLE_IGNORED = [
  /^e2e-results$/,
  /^(?:.*\/)?node_modules$/,
  /^\.husky\/_$/,
  /^\.indexion$/,
  /^\.tmp$/,
  /^dist$/,
  /^coverage$/,
  /^playwright-report$/,
  /^test-results$/,
  /^\.playwright-browsers$/,
];

function normalizePath(value) {
  return path
    .resolve(value)
    .replace(/[\\/]+$/, "")
    .toLowerCase();
}

function realPathOrResolved(value) {
  try {
    return realpathSync(value);
  } catch {
    return path.resolve(value);
  }
}

function isSameOrInside(child, parent) {
  const c = normalizePath(child);
  const p = normalizePath(parent);
  return c === p || c.startsWith(`${p}${path.sep}`) || c.startsWith(`${p}/`);
}

export function parseWorktreePorcelain(output) {
  const entries = [];
  let entry = null;
  for (const line of output.split(/\r?\n/)) {
    if (line.startsWith("worktree ")) {
      if (entry) entries.push(entry);
      entry = {
        path: line.slice("worktree ".length),
        branch: "",
        detached: false,
        locked: false,
        prunable: false,
      };
    } else if (!entry) {
      continue;
    } else if (line.startsWith("branch ")) {
      entry.branch = line.slice("branch ".length).replace(/^refs\/heads\//, "");
    } else if (line === "detached") {
      entry.detached = true;
    } else if (line === "locked" || line.startsWith("locked ")) {
      entry.locked = true;
    } else if (line === "prunable" || line.startsWith("prunable ")) {
      entry.prunable = true;
    }
  }
  if (entry) entries.push(entry);
  return entries;
}

export function parseArguments(argv) {
  const options = { paths: [], apply: false, deleteBranch: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") continue;
    if (arg === "--path") {
      const value = argv[++i];
      if (value === undefined) throw new Error("--path には worktree のpathを指定してください");
      options.paths.push(value);
    } else if (arg === "--apply") options.apply = true;
    else if (arg === "--delete-branch") options.deleteBranch = true;
    else throw new Error(`unknown option: ${arg}`);
  }
  if (options.deleteBranch && !options.apply) {
    throw new Error("--delete-branch は --apply と一緒に指定してください");
  }
  return options;
}

/**
 * Returns the ignored entries that are local data (not regenerable); `.env.local` is judged apart.
 * `.convex/` は e2e:isolated の使い捨てbackendだが、local deploymentで開発するworktreeでは
 * pnpm run dev のDBとcredentialも同じ場所に置く（skills/local-dev-env）ので、そのときだけ残す。
 */
export function judgeIgnoredEntries(entries, { localDeployment = false } = {}) {
  return entries
    .map((entry) => entry.replace(/\/+$/, ""))
    .map((entry, index) => ({ name: entry, raw: entries[index] }))
    .filter(({ name }) => name !== ".env.local")
    .filter(({ name }) => !(name === ".convex" && !localDeployment))
    .filter(({ name }) => !REGENERABLE_IGNORED.some((pattern) => pattern.test(name)))
    .map(({ raw }) => raw);
}

const LSOF_DIAGNOSTIC = / \((?:readlink|stat|lstat|opendir|open|readdir): [^)]*\)$/;

function selectsLocalDeployment(envText) {
  return /^CONVEX_DEPLOYMENT=\s*local:/m.test(envText ?? "");
}

/**
 * Parses `lsof -a -d cwd -Fn`. Returns null when any process cwd could not be read
 * (e.g. `n/proc/2047/cwd (readlink: Permission denied)`), because that process may be using a candidate.
 */
export function parseLsofCwdPaths(output) {
  const names = String(output)
    .split(/\r?\n/)
    .filter((line) => line.startsWith("n"))
    .map((line) => line.slice(1));
  if (names.length === 0) return null;
  // lsof が読み取りに失敗したときの診断（例: ` (readlink: Permission denied)`）。普通の名前の括弧書きとは区別する
  if (names.some((name) => !name.startsWith("/") || LSOF_DIAGNOSTIC.test(name))) return null;
  return names;
}

function defaultGit(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function defaultListMergedPrs(branch, cwd) {
  const output = execFileSync(
    "gh",
    ["pr", "list", "--head", branch, "--state", "merged", "--json", "number,headRefOid"],
    { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  return JSON.parse(output);
}

/** Returns every process cwd, or null when it cannot be read (lsof missing or failing). */
function defaultListCwdPaths() {
  try {
    const output = execFileSync("lsof", ["-a", "-d", "cwd", "-Fn"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    });
    return parseLsofCwdPaths(output);
  } catch {
    return null;
  }
}

function resolveCanonicalEnvPath(env, previewEntry) {
  if (env.KAKEIBO_E2E_ENV_CANONICAL) return path.resolve(env.KAKEIBO_E2E_ENV_CANONICAL);
  return previewEntry ? path.join(previewEntry.path, ".env.local") : null;
}

function errorMessage(error) {
  const stderr = error?.stderr ? String(error.stderr).trim() : "";
  return stderr || (error instanceof Error ? error.message : String(error));
}

/**
 * Judges one candidate. Returns `{ keep: reason }` or `{ eligible: true }`;
 * `failed: true` marks a lookup failure that makes the run exit 1.
 */
function judgeCandidate(entry, ctx) {
  const { git, listMergedPrs, cwdPaths, canonicalEnvPath, canonicalPath } = ctx;

  if (entry.locked) return { keep: "lockされている（git worktree unlock は別途判断）" };
  if (entry.prunable || !existsSync(entry.path)) {
    return { keep: "worktreeのディレクトリが無い（git worktree prune は別途判断）" };
  }
  if (!entry.branch) return { keep: "branchが無い（detached HEAD）" };

  let status;
  try {
    status = git(["-C", entry.path, "status", "--porcelain"], canonicalPath);
  } catch (error) {
    return { keep: `未確認（statusを読めない: ${errorMessage(error)}）` };
  }
  if (status.trim() !== "") return { keep: "未コミットの変更がある" };

  let head;
  let prs;
  try {
    head = git(["-C", entry.path, "rev-parse", "HEAD"], canonicalPath).trim();
    prs = listMergedPrs(entry.branch, canonicalPath);
  } catch (error) {
    return {
      keep: `未確認（マージ済みPRを照合できない: ${errorMessage(error)}）`,
      failed: true,
    };
  }
  if (prs.length === 0) return { keep: "マージ済みPRが無い" };
  if (!prs.some((pr) => pr.headRefOid === head)) {
    return { keep: "HEADがマージ済みPRの最終HEADと一致しない" };
  }

  if (cwdPaths === null) return { keep: "未確認（使用中か確かめられない）" };
  const roots = [entry.path, realPathOrResolved(entry.path)];
  const using = cwdPaths.find((cwd) => roots.some((root) => isSameOrInside(cwd, root)));
  if (using) return { keep: `使用中（processのcwd: ${using}）` };

  if (
    canonicalEnvPath &&
    [canonicalEnvPath, realPathOrResolved(canonicalEnvPath)].some((candidate) =>
      roots.some((root) => isSameOrInside(candidate, root)),
    )
  ) {
    return { keep: ".env.localの正本がこのworktreeの中にある" };
  }

  const envPath = path.join(entry.path, ".env.local");
  if (existsSync(envPath)) {
    let canonical;
    try {
      if (!canonicalEnvPath) throw new Error("正本のpathを特定できない");
      canonical = readFileSync(canonicalEnvPath);
    } catch {
      return { keep: ".env.localの正本を読めない" };
    }
    if (!canonical.equals(readFileSync(envPath))) return { keep: ".env.localが正本と違う" };
  }

  let ignored;
  try {
    ignored = git(["-C", entry.path, "status", "--porcelain", "--ignored", "-z"], canonicalPath)
      .split("\0")
      .filter((record) => record.startsWith("!! "))
      .map((record) => record.slice(3));
  } catch (error) {
    return { keep: `未確認（ignoredファイルを読めない: ${errorMessage(error)}）` };
  }
  const envText = existsSync(envPath) ? readFileSync(envPath, "utf8") : null;
  const localData = judgeIgnoredEntries(ignored, {
    localDeployment: selectsLocalDeployment(envText),
  });
  if (localData.length > 0) return { keep: `要判断（ローカルデータ: ${localData.join(", ")}）` };

  return { eligible: true };
}

function selectTargets(entries, options) {
  if (options.paths.length === 0) {
    // 絞り込みが無いときは、保護branchのworktreeを候補の一覧に出さない
    return {
      targets: entries.slice(1).filter((entry) => !PROTECTED_BRANCHES.has(entry.branch)),
      unknown: [],
    };
  }
  const targets = [];
  const unknown = [];
  for (const requested of options.paths) {
    const match = entries.find(
      (entry) =>
        normalizePath(entry.path) === normalizePath(requested) ||
        normalizePath(realPathOrResolved(entry.path)) ===
          normalizePath(realPathOrResolved(requested)),
    );
    if (!match) unknown.push(requested);
    else if (!targets.includes(match)) targets.push(match);
  }
  return { targets, unknown };
}

export function runCleanup({
  cwd = process.cwd(),
  options,
  env = process.env,
  git = defaultGit,
  listMergedPrs = defaultListMergedPrs,
  listCwdPaths = defaultListCwdPaths,
  afterRemove = () => {},
  log = console.log,
  logError = console.error,
} = {}) {
  let entries;
  try {
    entries = parseWorktreePorcelain(git(["worktree", "list", "--porcelain"], cwd));
  } catch (error) {
    logError(`error: git worktree list に失敗: ${errorMessage(error)}`);
    return 1;
  }
  const canonicalPath = entries[0]?.path;
  if (!canonicalPath) {
    logError("error: clone元のworktreeを特定できない");
    return 1;
  }

  const { targets, unknown } = selectTargets(entries, options);
  if (unknown.length > 0) {
    for (const requested of unknown) {
      logError(`error: git worktree list に無いpath: ${requested}`);
    }
    return 1;
  }

  const previewEntry = entries.find((entry) => entry.branch === "preview");
  const ctx = {
    git,
    listMergedPrs,
    cwdPaths: null,
    canonicalEnvPath: resolveCanonicalEnvPath(env, previewEntry),
    canonicalPath,
  };
  let exitCode = 0;
  const eligible = [];

  const judgeable = [];
  for (const entry of targets) {
    const label = `${entry.path} (${entry.branch || "detached"})`;
    if (entry === entries[0]) {
      log(`${label} => KEEP: clone元は候補にしない`);
    } else if (PROTECTED_BRANCHES.has(entry.branch)) {
      log(`${label} => KEEP: ${entry.branch} のworktreeは候補にしない`);
    } else {
      judgeable.push(entry);
    }
  }
  if (judgeable.length > 0) ctx.cwdPaths = listCwdPaths();

  for (const entry of judgeable) {
    const label = `${entry.path} (${entry.branch || "detached"})`;
    const verdict = judgeCandidate(entry, ctx);
    if (verdict.failed) exitCode = 1;
    if (verdict.eligible) {
      log(`${label} => ELIGIBLE`);
      eligible.push(entry);
    } else {
      log(`${label} => KEEP: ${verdict.keep}`);
    }
  }

  if (!options.apply) return exitCode;
  if (eligible.length === 0) {
    log("APPLY: 消せる候補（ELIGIBLE）が無い");
    return exitCode;
  }

  const statusBefore = git(["status", "--porcelain"], canonicalPath);
  const removed = new Set();
  for (const entry of eligible) {
    try {
      git(["worktree", "remove", entry.path], canonicalPath);
    } catch (error) {
      logError(`error: git worktree remove に失敗: ${entry.path}: ${errorMessage(error)}`);
      exitCode = 1;
      continue;
    }
    removed.add(entry);
    log(`REMOVED: ${entry.path}`);
    if (options.deleteBranch) {
      try {
        git(["branch", "-d", entry.branch], canonicalPath);
        log(`BRANCH_DELETED: ${entry.branch}`);
      } catch (error) {
        logError(
          `error: git branch -d に失敗（branchは残す）: ${entry.branch}: ${errorMessage(error)}`,
        );
        exitCode = 1;
      }
    }
  }
  afterRemove();

  const remaining = parseWorktreePorcelain(git(["worktree", "list", "--porcelain"], canonicalPath));
  for (const entry of eligible) {
    if (!removed.has(entry)) continue;
    if (existsSync(entry.path)) {
      logError(`error: 削除後もディレクトリが残っている: ${entry.path}`);
      exitCode = 1;
      continue;
    }
    if (remaining.some((item) => normalizePath(item.path) === normalizePath(entry.path))) {
      logError(`error: 削除後もgit worktree listに残っている: ${entry.path}`);
      exitCode = 1;
    } else {
      log(`VERIFIED: git worktree list から消えた: ${entry.path}`);
    }
  }
  const statusAfter = git(["status", "--porcelain"], canonicalPath);
  if (statusAfter === statusBefore) {
    log("VERIFIED: clone元のgit statusは変わっていない");
  } else {
    logError("error: clone元のgit statusが変わった。内容を確認すること");
    exitCode = 1;
  }
  return exitCode;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = runCleanup({ options: parseArguments(process.argv.slice(2)) });
  } catch (error) {
    console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
