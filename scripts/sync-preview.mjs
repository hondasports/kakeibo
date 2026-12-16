#!/usr/bin/env node
/**
 * ローカル preview を origin/preview へ fast-forward で同期する。
 * 未追跡・未コミット・ignoredのファイルを持つworktreeでも、それらを変えずに進める。
 * 手順の意味は skills/preview-promotion の「A. ローカル preview の同期」。判定条件の正本はこのscript。
 *
 * 使い方:
 *   node scripts/sync-preview.mjs [--dry-run] [--worktree <previewのworktree path>]
 *
 *   --dry-run   同期せず判定結果だけを出す（fetch は行う）
 *   --worktree  preview をcheckoutしているworktreeを明示する（省略時は git worktree list から探す）
 *
 * 出力: `SYNC_PREVIEW status: PASS|STOP` と理由。
 * 終了コード: 0 PASS / 1 STOP・引数エラー
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** 保護する状態の記録から除く生成物のディレクトリ（repo root 直下からの path）。 */
export const EXCLUDED_DIRECTORIES = [
  "node_modules",
  ".pnpm-store",
  ".playwright-browsers",
  "dist",
  "coverage",
  "playwright-report",
  "test-results",
  ".husky/_",
  ".indexion",
];

/** 進行中の操作を示す .git 内の名前。 */
const IN_PROGRESS_MARKERS = ["MERGE_HEAD", "rebase-merge", "rebase-apply", "CHERRY_PICK_HEAD"];

class StopError extends Error {
  constructor(reason, details = []) {
    super(reason);
    this.reason = reason;
    this.details = details;
  }
}

/** git を実行して { status, stdout, stderr } を返す。差し替え可能（unitテストで固定応答にする）。 */
export function runGit(args, { cwd } = {}) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
  });
  if (result.error) throw result.error;
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

export function parseWorktrees(porcelain) {
  return porcelain
    .split(/\n\s*\n/)
    .map((block) => block.split("\n"))
    .map((lines) => {
      const worktree = lines.find((line) => line.startsWith("worktree "));
      if (!worktree) return null;
      const branch = lines.find((line) => line.startsWith("branch "));
      return {
        path: worktree.slice("worktree ".length),
        branch: branch ? branch.slice("branch refs/heads/".length) : null,
      };
    })
    .filter(Boolean);
}

/** `git status --porcelain --ignored -z` の各path（renameは両側）。ディレクトリ末尾の `/` は除く。 */
export function parseStatusZ(output) {
  const tokens = output.split("\0");
  const entries = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token) continue;
    const xy = token.slice(0, 2);
    entries.push({ xy, path: trimSlash(token.slice(3)) });
    if (/[RC]/.test(xy)) {
      index += 1;
      if (tokens[index]) entries.push({ xy, path: trimSlash(tokens[index]) });
    }
  }
  return entries;
}

function trimSlash(value) {
  return value.replace(/\/+$/, "");
}

export function isExcludedPath(relative) {
  return EXCLUDED_DIRECTORIES.some(
    (excluded) => relative === excluded || relative.startsWith(`${excluded}/`),
  );
}

/** 同じpath、またはどちらかがもう一方のディレクトリ配下にあるとき重なる。 */
export function pathsOverlap(left, right) {
  return left === right || left.startsWith(`${right}/`) || right.startsWith(`${left}/`);
}

function describeEntry(absolute) {
  let stat;
  try {
    stat = lstatSync(absolute);
  } catch {
    return { kind: "missing", text: "missing" };
  }
  const mode = (stat.mode & 0o7777).toString(8);
  if (stat.isSymbolicLink())
    return { kind: "symlink", text: `symlink -> ${readlinkSync(absolute)}` };
  if (stat.isDirectory()) return { kind: "directory", text: `directory mode=${mode}` };
  if (stat.isFile()) {
    const sha256 = createHash("sha256").update(readFileSync(absolute)).digest("hex");
    return { kind: "file", text: `file mode=${mode} sha256=${sha256}` };
  }
  return { kind: "other", text: `other mode=${mode}` };
}

/** 1つのpath（ディレクトリは配下を再帰、シンボリックリンクはたどらない）の状態を { 相対path: 記述 } にする。 */
function recordTree(root, relative, entries) {
  if (isExcludedPath(relative)) return;
  const described = describeEntry(path.join(root, relative));
  entries[relative] = described.text;
  if (described.kind !== "directory") return;
  for (const name of readdirSync(path.join(root, relative)).sort()) {
    recordTree(root, `${relative}/${name}`, entries);
  }
}

/** 保護対象のpath一覧について、working tree の状態とindexの内容（mode・blob）を記録する。 */
export function snapshotPaths({ root, paths, git = runGit }) {
  const snapshot = {};
  for (const relative of paths) {
    const entries = {};
    recordTree(root, relative, entries);
    const index = git(["ls-files", "-s", "--", relative], { cwd: root });
    snapshot[relative] = {
      entries,
      index: index.status === 0 ? index.stdout : `error: ${index.stderr}`,
    };
  }
  return snapshot;
}

export function diffSnapshots(before, after) {
  const differences = [];
  for (const relative of Object.keys(before)) {
    const left = before[relative];
    const right = after[relative];
    for (const key of new Set([...Object.keys(left.entries), ...Object.keys(right.entries)])) {
      if (left.entries[key] !== right.entries[key]) {
        differences.push(
          `${key}: ${left.entries[key] ?? "(なし)"} => ${right.entries[key] ?? "(なし)"}`,
        );
      }
    }
    if (left.index !== right.index) {
      differences.push(
        `index ${relative}: ${left.index.trim() || "(なし)"} => ${right.index.trim() || "(なし)"}`,
      );
    }
  }
  return differences;
}

/** Returns stdout as is; status -z output starts with a column that may be a space. */
function mustRaw(result, description) {
  if (result.status !== 0) {
    throw new StopError(`${description} に失敗`, [result.stderr.trim() || result.stdout.trim()]);
  }
  return result.stdout;
}

function must(result, description) {
  return mustRaw(result, description).trim();
}

function findPreviewWorktree({ cwd, worktree, git }) {
  const listed = must(
    git(["worktree", "list", "--porcelain"], { cwd: worktree ?? cwd }),
    "git worktree list",
  );
  const previews = parseWorktrees(listed).filter((entry) => entry.branch === "preview");
  if (previews.length === 0) {
    throw new StopError("branch preview をcheckoutしているworktreeが見つからない");
  }
  if (worktree === undefined) return previews[0].path;
  const wanted = realpathSync(worktree);
  const match = previews.find((entry) => realpathSync(entry.path) === wanted);
  if (!match) throw new StopError(`${worktree} は preview をcheckoutしているworktreeではない`);
  return match.path;
}

function findInProgress({ root, git }) {
  return IN_PROGRESS_MARKERS.filter((name) => {
    const located = git(["rev-parse", "--git-path", name], { cwd: root });
    return located.status === 0 && existsSync(path.resolve(root, located.stdout.trim()));
  });
}

export function runSyncPreview({
  cwd = process.cwd(),
  worktree,
  dryRun = false,
  git = runGit,
} = {}) {
  const lines = [];
  try {
    const root = findPreviewWorktree({ cwd, worktree, git });
    lines.push(`worktree: ${root}`);

    const inProgress = findInProgress({ root, git });
    if (inProgress.length > 0) {
      throw new StopError(`進行中の操作がある: ${inProgress.join(", ")}`);
    }

    const statusOutput = mustRaw(
      git(["status", "--porcelain", "--ignored", "-z"], { cwd: root }),
      "git status",
    );
    const protectedPaths = [
      ...new Set(
        parseStatusZ(statusOutput)
          .map((entry) => entry.path)
          .filter((relative) => !isExcludedPath(relative)),
      ),
    ];
    const before = snapshotPaths({ root, paths: protectedPaths, git });
    lines.push(`protected: ${protectedPaths.length} paths`);
    lines.push(`excluded directories (記録しない): ${EXCLUDED_DIRECTORIES.join(", ")}`);

    must(git(["fetch", "origin", "preview"], { cwd: root }), "git fetch origin preview");

    const ancestor = git(["merge-base", "--is-ancestor", "preview", "origin/preview"], {
      cwd: root,
    });
    if (ancestor.status === 1) {
      throw new StopError(
        "preview は origin/preview へ fast-forward で進められない（ローカルに独自のcommitがある）",
      );
    }
    must(ancestor, "git merge-base --is-ancestor");

    const incoming = must(
      git(["diff", "--name-only", "--no-renames", "-z", "preview", "origin/preview"], {
        cwd: root,
      }),
      "git diff --name-only",
    )
      .split("\0")
      .filter(Boolean);
    const overlapped = incoming.filter((changed) =>
      protectedPaths.some((kept) => pathsOverlap(kept, changed)),
    );
    if (overlapped.length > 0) {
      throw new StopError(`取り込む変更が保護するpathと重なる: ${overlapped.join(", ")}`, [
        `重なった保護対象: ${protectedPaths.filter((kept) => overlapped.some((changed) => pathsOverlap(kept, changed))).join(", ")}`,
      ]);
    }
    lines.push(`incoming files: ${incoming.length}`);

    const headBefore = must(git(["rev-parse", "HEAD"], { cwd: root }), "git rev-parse HEAD");
    const target = must(
      git(["rev-parse", "origin/preview"], { cwd: root }),
      "git rev-parse origin/preview",
    );
    if (dryRun) {
      lines.push(`HEAD: ${headBefore} -> ${target} (動かしていない)`);
      return finish("PASS", "dry-run: 同期できる（HEADは動かしていない）", lines);
    }

    const merged = git(["merge", "--ff-only", "--no-overwrite-ignore", "origin/preview"], {
      cwd: root,
    });
    if (merged.status !== 0) {
      throw new StopError("git merge --ff-only に失敗（以降の操作はしない）", [
        merged.stderr.trim() || merged.stdout.trim(),
      ]);
    }

    const problems = [];
    const after = snapshotPaths({ root, paths: protectedPaths, git });
    problems.push(...diffSnapshots(before, after));
    const headAfter = must(git(["rev-parse", "HEAD"], { cwd: root }), "git rev-parse HEAD");
    if (headAfter !== target) problems.push(`HEAD ${headAfter} が origin/preview ${target} と違う`);
    const counts = must(
      git(["rev-list", "--left-right", "--count", "preview...origin/preview"], { cwd: root }),
      "git rev-list --left-right --count",
    ).split(/\s+/);
    if (counts.join(" ") !== "0 0")
      problems.push(`rev-list --left-right --count が ${counts.join(" ")}（0 0 ではない）`);
    if (problems.length > 0) {
      throw new StopError("同期後の照合が合わない（これ以上操作せず差分を報告する）", problems);
    }

    lines.push(`HEAD: ${headBefore} -> ${headAfter}`);
    return finish(
      "PASS",
      "origin/preview へ fast-forward した。保護したpathは変わっていない",
      lines,
    );
  } catch (error) {
    if (!(error instanceof StopError)) throw error;
    lines.push(...error.details.map((detail) => `  ${detail}`));
    return finish("STOP", error.reason, lines);
  }
}

function finish(status, reason, lines) {
  return { status, reason, lines, exitCode: status === "PASS" ? 0 : 1 };
}

export function parseArguments(args) {
  const parsed = { dryRun: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--") continue;
    if (arg === "--dry-run") parsed.dryRun = true;
    else if (arg === "--worktree") {
      parsed.worktree = args[index + 1];
      if (!parsed.worktree) throw new Error("--worktree には path を指定してください");
      index += 1;
    } else throw new Error(`未知の引数: ${arg}`);
  }
  return parsed;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  try {
    const result = runSyncPreview(parseArguments(process.argv.slice(2)));
    console.log(`SYNC_PREVIEW status: ${result.status}`);
    console.log(`reason: ${result.reason}`);
    for (const line of result.lines) console.log(line);
    process.exitCode = result.exitCode;
  } catch (error) {
    console.log("SYNC_PREVIEW status: STOP");
    console.log(`reason: ${error.message}`);
    process.exitCode = 1;
  }
}
