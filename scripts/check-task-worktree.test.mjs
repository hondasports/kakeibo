import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  GIT_FIXTURE_OPTIONS,
  GIT_FIXTURE_TEST_TIMEOUT_MS,
} from "./helpers/git-fixture-test-timeout.mjs";
import {
  evaluateWorkspaceState,
  findSetupGaps,
  isDocumentationOnlyPath,
  parseArguments,
  parseWorktreeList,
  runHookPreflight,
  runWorkspacePreflight,
  stagedFilesRequireIsolation,
} from "./check-task-worktree.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("parseWorktreeList", () => {
  it("parses linked worktrees and detached entries", () => {
    const entries = parseWorktreeList(
      [
        "worktree C:/repo",
        "HEAD abc123",
        "branch refs/heads/preview",
        "",
        "worktree C:/tmp/task",
        "HEAD def456",
        "branch refs/heads/codex/task",
        "",
        "worktree C:/tmp/detached",
        "HEAD ghi789",
        "detached",
      ].join("\n"),
    );

    expect(entries).toEqual([
      { path: "C:/repo", branch: "preview", detached: false },
      { path: "C:/tmp/task", branch: "codex/task", detached: false },
      { path: "C:/tmp/detached", branch: "", detached: true },
    ]);
  });
});

describe("evaluateWorkspaceState", () => {
  const isolatedTask = {
    branch: "codex/task",
    currentPath: "C:/tmp/task",
    canonicalPath: "C:/repo",
    registered: true,
    dirty: false,
  };

  it("passes for a clean isolated task worktree", () => {
    expect(evaluateWorkspaceState({ ...isolatedTask, requireClean: true })).toMatchObject({
      ok: true,
      errors: [],
      baseline: "CLEAN",
    });
  });

  it("rejects protected branches", () => {
    expect(
      evaluateWorkspaceState({ ...isolatedTask, branch: "preview", requireClean: true }),
    ).toMatchObject({ ok: false });
    expect(
      evaluateWorkspaceState({ ...isolatedTask, branch: "main", requireClean: true }),
    ).toMatchObject({ ok: false });
  });

  it("rejects detached HEAD", () => {
    expect(
      evaluateWorkspaceState({ ...isolatedTask, branch: "", requireClean: true }),
    ).toMatchObject({
      ok: false,
    });
  });

  it("rejects the canonical worktree even on a task branch", () => {
    expect(
      evaluateWorkspaceState({
        ...isolatedTask,
        currentPath: "C:/repo",
        branch: "codex/task",
        requireClean: true,
      }),
    ).toMatchObject({ ok: false });
  });

  it("rejects an unregistered worktree", () => {
    expect(
      evaluateWorkspaceState({ ...isolatedTask, registered: false, requireClean: true }),
    ).toMatchObject({ ok: false });
  });

  it("fails when a setup gap is reported, even without requiring a clean baseline", () => {
    expect(
      evaluateWorkspaceState({
        ...isolatedTask,
        requireClean: false,
        setupGaps: ["node_modules is missing"],
      }),
    ).toMatchObject({ ok: false, errors: ["node_modules is missing"] });
  });

  it("requires a clean baseline only when requested", () => {
    expect(
      evaluateWorkspaceState({ ...isolatedTask, dirty: true, requireClean: false }),
    ).toMatchObject({
      ok: true,
      baseline: "DIRTY",
    });
    expect(
      evaluateWorkspaceState({ ...isolatedTask, dirty: true, requireClean: true }),
    ).toMatchObject({
      ok: false,
      baseline: "DIRTY",
    });
  });
});

describe("documentation-only exceptions", () => {
  it("keeps policy and executable process files inside the isolation requirement", () => {
    expect(isDocumentationOnlyPath("docs/development-process.md")).toBe(true);
    expect(isDocumentationOnlyPath("README.md")).toBe(true);
    expect(isDocumentationOnlyPath("AGENTS.md")).toBe(false);
    expect(isDocumentationOnlyPath("skills/workspace-preflight/SKILL.md")).toBe(false);
    expect(isDocumentationOnlyPath("scripts/check-task-worktree.mjs")).toBe(false);
    expect(isDocumentationOnlyPath("src/example.ts")).toBe(false);
  });

  it("requires isolation when any staged path is not documentation-only", () => {
    expect(stagedFilesRequireIsolation(["docs/guide.md", "README.md"])).toBe(false);
    expect(stagedFilesRequireIsolation(["docs/guide.md", "AGENTS.md"])).toBe(true);
    expect(stagedFilesRequireIsolation([])).toBe(false);
  });

  it("skips a bare '--' forwarded by pnpm run", () => {
    expect(parseArguments(["--", "--staged"])).toEqual({
      requireClean: false,
      staged: true,
      hook: false,
    });
    expect(parseArguments(["--"])).toEqual({ requireClean: false, staged: false, hook: false });
  });
});

describe("findSetupGaps", () => {
  it("reports nothing when hooks and dependencies are installed", () => {
    expect(
      findSetupGaps({ hooksPath: ".husky/_", prePushHookExists: true, nodeModulesExists: true }),
    ).toEqual([]);
  });

  it("reports a missing hook path, a missing pre-push hook and missing dependencies", () => {
    expect(
      findSetupGaps({ hooksPath: "", prePushHookExists: false, nodeModulesExists: true }),
    ).toHaveLength(1);
    expect(
      findSetupGaps({ hooksPath: ".husky/_", prePushHookExists: false, nodeModulesExists: true }),
    ).toEqual([expect.stringContaining(".husky/_/pre-push")]);
    expect(
      findSetupGaps({ hooksPath: ".husky/_", prePushHookExists: true, nodeModulesExists: false }),
    ).toEqual([expect.stringContaining("node_modules")]);
  });
});

// 実際のgitリポジトリとworktreeで、hookがどの編集を止めるかを確かめる。
describe("runHookPreflight and the setup check on real worktrees", GIT_FIXTURE_OPTIONS, () => {
  const gitEnv = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );
  const git = (cwd, ...args) =>
    execFileSync(
      "git",
      ["-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args],
      { cwd, encoding: "utf8", env: gitEnv },
    );
  const silent = () => {};
  const hook = (filePath, key = "file_path") =>
    runHookPreflight({
      input: JSON.stringify({ tool_name: "Edit", tool_input: { [key]: filePath } }),
      scriptRepoRoot: repo,
      logError: silent,
    });

  let root;
  let repo;
  let task;

  beforeAll(() => {
    root = realpathSync(mkdtempSync(path.join(os.tmpdir(), "preflight-hook-")));
    repo = path.join(root, "repo");
    task = path.join(root, "task");
    mkdirSync(path.join(repo, "src"), { recursive: true });
    mkdirSync(path.join(repo, "docs"));
    writeFileSync(path.join(repo, "src", "app.ts"), "export {};\n");
    writeFileSync(path.join(repo, "docs", "guide.md"), "# guide\n");
    writeFileSync(path.join(repo, ".gitignore"), ".tmp/\nnode_modules/\n.husky/_/\n");
    git(repo, "init", "-q", "-b", "preview");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "init");
    git(repo, "worktree", "add", "-q", task, "-b", "task/example");
    git(repo, "config", "core.hooksPath", ".husky/_");
    mkdirSync(path.join(task, ".husky", "_"), { recursive: true });
    writeFileSync(path.join(task, ".husky", "_", "pre-push"), "");
    mkdirSync(path.join(task, "node_modules"));
  }, GIT_FIXTURE_TEST_TIMEOUT_MS);

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("blocks an edit to a tracked file on the canonical protected worktree", () => {
    expect(hook(path.join(repo, "src", "app.ts"))).toBe(2);
    expect(hook(path.join(repo, "src", "new-dir", "new.ts"))).toBe(2);
  });

  it("blocks an edit addressed through a symlinked directory", () => {
    const link = path.join(root, "link-to-repo");
    symlinkSync(repo, link, "dir");
    expect(hook(path.join(link, "src", "app.ts"))).toBe(2);
    expect(hook(path.join(link, "src", "new-dir", "new.ts"))).toBe(2);
  });

  it("lets ignored files, documentation and files outside the repository through", () => {
    expect(hook(path.join(repo, ".tmp", "handoff-1-codex", "request.md"))).toBe(0);
    expect(hook(path.join(repo, "docs", "guide.md"))).toBe(0);
    expect(hook(path.join(root, "outside", "note.txt"))).toBe(0);

    const otherRepo = path.join(root, "other");
    mkdirSync(otherRepo);
    git(otherRepo, "init", "-q", "-b", "main");
    expect(hook(path.join(otherRepo, "file.ts"))).toBe(0);
  });

  it("allows edits in a set-up task worktree, including a dirty one and NotebookEdit paths", () => {
    writeFileSync(path.join(task, "src", "app.ts"), "export const changed = 1;\n");
    expect(hook(path.join(task, "src", "app.ts"))).toBe(0);
    expect(hook(path.join(task, "src", "deep", "new.ts"))).toBe(0);
    expect(hook(path.join(task, "notebooks", "a.ipynb"), "notebook_path")).toBe(0);
    git(task, "checkout", "--", "src/app.ts");
  });

  it("blocks edits and fails --require-clean in a task worktree without the setup", () => {
    rmSync(path.join(task, "node_modules"), { recursive: true });
    try {
      expect(hook(path.join(task, "src", "app.ts"))).toBe(2);
      expect(
        runWorkspacePreflight({ cwd: task, requireClean: true, log: silent, logError: silent }),
      ).toBe(1);
      expect(runWorkspacePreflight({ cwd: task, log: silent, logError: silent })).toBe(0);
    } finally {
      mkdirSync(path.join(task, "node_modules"));
    }
    expect(
      runWorkspacePreflight({ cwd: task, requireClean: true, log: silent, logError: silent }),
    ).toBe(0);
  });

  it("reports unreadable input as a non-blocking error and ignores calls without a path", () => {
    expect(runHookPreflight({ input: "not json", scriptRepoRoot: repo, logError: silent })).toBe(3);
    expect(
      runHookPreflight({ input: JSON.stringify({ tool_input: {} }), scriptRepoRoot: repo }),
    ).toBe(0);
  });
});

describe("Claude Code hook wiring", () => {
  const settings = JSON.parse(
    readFileSync(path.join(REPO_ROOT, ".claude", "settings.json"), "utf8"),
  );
  const entry = (settings.hooks?.PreToolUse ?? []).find((candidate) =>
    candidate.hooks?.some((h) => h.command.includes(".claude/hooks/workspace-preflight.sh")),
  );
  const outside = path.join(os.tmpdir(), "outside-of-repo", "note.txt");
  const runHook = (pathEnv, input = { tool_name: "Edit", tool_input: { file_path: outside } }) =>
    spawnSync("/bin/sh", [path.join(REPO_ROOT, ".claude", "hooks", "workspace-preflight.sh")], {
      input: typeof input === "string" ? input : JSON.stringify(input),
      encoding: "utf8",
      env: { PATH: pathEnv, CLAUDE_PROJECT_DIR: REPO_ROOT },
    });
  const binWith = (scripts) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "hook-bin-"));
    for (const [name, body] of Object.entries(scripts)) {
      writeFileSync(path.join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    }
    return dir;
  };

  it("runs the hook preflight before every file-editing tool", () => {
    expect(entry).toBeDefined();
    const matcher = new RegExp(`^(?:${entry.matcher})$`);
    for (const tool of ["Edit", "Write", "MultiEdit", "NotebookEdit"]) {
      expect(matcher.test(tool), tool).toBe(true);
    }
  });

  it("passes the preflight result through: 0 to allow and 3 for unreadable input", () => {
    const nodeBin = path.dirname(process.execPath);
    expect(runHook(nodeBin).status).toBe(0);
    expect(runHook(nodeBin, "not json").status).toBe(3);
  });

  it("blocks edits when the preflight cannot be started", () => {
    const empty = binWith({});
    const failingMise = binWith({ mise: "exit 1" });
    const crashingNode = binWith({ node: "exit 1" });
    try {
      const noRuntime = runHook(empty);
      expect(noRuntime.status).toBe(2);
      expect(noRuntime.stderr).toContain("mise install");
      expect(runHook(failingMise).status).toBe(2);
      expect(runHook(crashingNode).status).toBe(2);
    } finally {
      for (const dir of [empty, failingMise, crashingNode]) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});
