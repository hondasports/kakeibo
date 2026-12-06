import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROTECTED_BRANCHES = new Set(["main", "preview"]);
const SETUP_COMMAND = "pnpm run setup:worktree";
const SCRIPT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function normalizePath(value) {
  return path
    .resolve(value)
    .replace(/[\\/]+$/, "")
    .toLowerCase();
}

export function parseWorktreeList(output) {
  const entries = [];
  let entry = null;

  for (const line of output.split(/\r?\n/)) {
    if (line.startsWith("worktree ")) {
      if (entry) entries.push(entry);
      entry = { path: line.slice("worktree ".length), branch: "", detached: false };
      continue;
    }

    if (!entry) continue;
    if (line.startsWith("branch ")) {
      entry.branch = line.slice("branch ".length).replace(/^refs\/heads\//, "");
    } else if (line === "detached") {
      entry.detached = true;
    }
  }

  if (entry) entries.push(entry);
  return entries;
}

export function isDocumentationOnlyPath(filePath) {
  const normalized = String(filePath)
    .replaceAll("\\", "/")
    .replace(/^\.\/+/, "");

  return normalized === "README.md" || normalized.startsWith("docs/");
}

export function stagedFilesRequireIsolation(files) {
  return files.some((file) => !isDocumentationOnlyPath(file));
}

/**
 * Lists the per-worktree setup steps that are missing. Without the hooks the
 * pre-commit / pre-push gates are silently skipped, so a missing hook is a failure.
 */
export function findSetupGaps({ hooksPath, prePushHookExists, nodeModulesExists }) {
  const gaps = [];
  if (!hooksPath) {
    gaps.push(`git core.hooksPath is not set; run \`${SETUP_COMMAND}\``);
  } else if (!prePushHookExists) {
    gaps.push(`git hook '${hooksPath}/pre-push' is missing; run \`${SETUP_COMMAND}\``);
  }
  if (!nodeModulesExists) {
    gaps.push(`node_modules is missing; run \`${SETUP_COMMAND}\``);
  }
  return gaps;
}

export function evaluateWorkspaceState({
  branch,
  currentPath,
  canonicalPath,
  registered,
  dirty,
  requireClean,
  setupGaps = [],
}) {
  const errors = [...setupGaps];

  if (!branch) {
    errors.push("detached HEAD or branch name could not be determined");
  } else if (PROTECTED_BRANCHES.has(branch)) {
    errors.push(`protected base branch '${branch}' is not a task branch`);
  }

  if (!canonicalPath) {
    errors.push("canonical worktree could not be determined");
  } else if (normalizePath(currentPath) === normalizePath(canonicalPath)) {
    errors.push("current directory is the canonical worktree");
  }

  if (!registered) {
    errors.push("current worktree is not registered in git worktree list");
  }

  if (requireClean && dirty) {
    errors.push("baseline worktree is dirty; resolve pre-existing changes before editing");
  }

  return {
    ok: errors.length === 0,
    errors,
    baseline: dirty ? "DIRTY" : "CLEAN",
  };
}

function runGit(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function readStagedFiles(cwd) {
  const output = runGit(["diff", "--cached", "--name-only", "--diff-filter=ACDMRTUXB", "-z"], cwd);
  return output.split("\0").filter(Boolean);
}

function printResult({
  result,
  branch,
  currentPath,
  canonicalPath,
  scope,
  log = console.log,
  logError = console.error,
}) {
  log(`WORKSPACE_PREFLIGHT status: ${result.ok ? "PASS" : "FAIL"}`);
  if (scope) log(`scope: ${scope}`);
  log(`branch: ${branch === null ? "(not checked)" : branch || "(detached)"}`);
  log(`current_worktree: ${currentPath === null ? "(not checked)" : currentPath || "(unknown)"}`);
  log(
    `canonical_worktree: ${canonicalPath === null ? "(not checked)" : canonicalPath || "(unknown)"}`,
  );
  log(`baseline: ${result.baseline}`);
  for (const error of result.errors) logError(`error: ${error}`);
}

function readSetupGaps(cwd) {
  let hooksPath = "";
  try {
    hooksPath = runGit(["config", "--get", "core.hooksPath"], cwd).trim();
  } catch {
    hooksPath = "";
  }
  return findSetupGaps({
    hooksPath,
    prePushHookExists: Boolean(hooksPath) && existsSync(path.resolve(cwd, hooksPath, "pre-push")),
    nodeModulesExists: existsSync(path.join(cwd, "node_modules")),
  });
}

export function runWorkspacePreflight({
  cwd = process.cwd(),
  requireClean = false,
  staged = false,
  checkSetup = requireClean,
  log = console.log,
  logError = console.error,
} = {}) {
  try {
    if (staged) {
      const stagedFiles = readStagedFiles(cwd);
      if (stagedFiles.length === 0) {
        printResult({
          result: { ok: true, errors: [], baseline: "NOT_CHECKED" },
          branch: null,
          currentPath: null,
          canonicalPath: null,
          scope: "no staged files",
        });
        return 0;
      }

      if (!stagedFilesRequireIsolation(stagedFiles)) {
        printResult({
          result: { ok: true, errors: [], baseline: "NOT_CHECKED" },
          branch: null,
          currentPath: null,
          canonicalPath: null,
          scope: "documentation-only exception",
        });
        return 0;
      }
    }

    const entries = parseWorktreeList(runGit(["worktree", "list", "--porcelain"], cwd));
    const currentPath = runGit(["rev-parse", "--show-toplevel"], cwd).trim();
    const branch = runGit(["branch", "--show-current"], cwd).trim();
    const status = runGit(["status", "--porcelain=v1"], cwd);
    const canonicalPath = entries[0]?.path || "";
    const registered = entries.some(
      (entry) => normalizePath(entry.path) === normalizePath(currentPath),
    );
    const result = evaluateWorkspaceState({
      branch,
      currentPath,
      canonicalPath,
      registered,
      dirty: status.length > 0,
      requireClean,
      setupGaps: checkSetup ? readSetupGaps(currentPath) : [],
    });

    printResult({ result, branch, currentPath, canonicalPath, log, logError });
    return result.ok ? 0 : 1;
  } catch (error) {
    logError("WORKSPACE_PREFLIGHT status: FAIL");
    logError(`error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

function nearestExistingDirectory(filePath) {
  let candidate = path.dirname(filePath);
  while (!existsSync(candidate)) {
    const parent = path.dirname(candidate);
    if (parent === candidate) return null;
    candidate = parent;
  }
  return statSync(candidate).isDirectory() ? candidate : path.dirname(candidate);
}

function gitCommonDir(cwd) {
  return normalizePath(
    runGit(["rev-parse", "--path-format=absolute", "--git-common-dir"], cwd).trim(),
  );
}

/**
 * Agent runtime hook (Claude Code PreToolUse). Reads the tool call JSON and blocks
 * (exit 2) an edit to a file tracked by this repository unless its worktree passes
 * the preflight. Files outside this repository, ignored files and documentation-only
 * paths (same exception as `--staged`) pass. A malformed input is reported as a
 * non-blocking error (exit 3) so that a protocol change does not stop every edit;
 * .claude/hooks/workspace-preflight.sh turns any other code (a launch failure) into 2.
 */
export function runHookPreflight({
  input,
  scriptRepoRoot = SCRIPT_REPO_ROOT,
  logError = console.error,
} = {}) {
  let filePath = "";
  try {
    const toolInput = JSON.parse(input)?.tool_input ?? {};
    filePath = toolInput.file_path ?? toolInput.notebook_path ?? "";
  } catch (error) {
    logError(`WORKSPACE_PREFLIGHT hook: unreadable input (${String(error)})`);
    return 3;
  }
  if (!filePath) return 0;

  const requestedPath = path.resolve(filePath);
  const directory = nearestExistingDirectory(requestedPath);
  if (!directory) return 0;
  // git returns the real path of the worktree, so compare against the real path of
  // the target too; a path through a symlink must not look like it is outside.
  const absolutePath = path.join(realpathSync(directory), path.relative(directory, requestedPath));

  let toplevel;
  try {
    if (gitCommonDir(directory) !== gitCommonDir(scriptRepoRoot)) return 0;
    toplevel = realpathSync(runGit(["rev-parse", "--show-toplevel"], directory).trim());
  } catch {
    return 0;
  }

  const relativePath = path.relative(toplevel, absolutePath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) return 0;
  if (isDocumentationOnlyPath(relativePath)) return 0;
  try {
    runGit(["check-ignore", "-q", "--", relativePath], toplevel);
    return 0;
  } catch {
    // not ignored: a repository change, so the preflight applies
  }

  const code = runWorkspacePreflight({
    cwd: toplevel,
    checkSetup: true,
    log: logError,
    logError,
  });
  if (code === 0) return 0;
  logError(
    `blocked edit: ${absolutePath}\n` +
      "Create a task worktree and run the setup there before editing " +
      "(skills/workspace-preflight).",
  );
  return 2;
}

export function parseArguments(args) {
  const options = { requireClean: false, staged: false, hook: false };
  for (const arg of args) {
    if (arg === "--") continue;
    if (arg === "--require-clean") options.requireClean = true;
    else if (arg === "--staged") options.staged = true;
    else if (arg === "--hook") options.hook = true;
    else throw new Error(`unknown option: ${arg}`);
  }
  return options;
}

const invokedPath = process.argv[1] ? normalizePath(process.argv[1]) : "";
const modulePath = normalizePath(fileURLToPath(import.meta.url));
if (invokedPath === modulePath) {
  try {
    const options = parseArguments(process.argv.slice(2));
    process.exitCode = options.hook
      ? runHookPreflight({ input: readFileSync(0, "utf8") })
      : runWorkspacePreflight(options);
  } catch (error) {
    console.error("WORKSPACE_PREFLIGHT status: FAIL");
    console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
