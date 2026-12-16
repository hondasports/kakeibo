import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  GIT_FIXTURE_OPTIONS,
  GIT_FIXTURE_TEST_TIMEOUT_MS,
} from "./helpers/git-fixture-test-timeout.mjs";
import {
  judgeIgnoredEntries,
  parseArguments,
  parseLsofCwdPaths,
  runCleanup,
} from "./cleanup-worktrees.mjs";

const gitEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) => !key.startsWith("GIT_") && key !== "KAKEIBO_E2E_ENV_CANONICAL",
  ),
);

function git(cwd, ...args) {
  return execFileSync(
    "git",
    ["-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args],
    { cwd, encoding: "utf8", env: gitEnv },
  );
}

describe("parseArguments", () => {
  it("collects repeated --path values and the apply flags", () => {
    expect(parseArguments(["--path", "/a", "--path", "/b", "--apply", "--delete-branch"])).toEqual({
      paths: ["/a", "/b"],
      apply: true,
      deleteBranch: true,
    });
  });

  it("defaults to judging only", () => {
    expect(parseArguments([])).toEqual({ paths: [], apply: false, deleteBranch: false });
  });

  it("rejects unknown options, a missing --path value and --delete-branch without --apply", () => {
    expect(() => parseArguments(["--force"])).toThrow(/--force/);
    expect(() => parseArguments(["--path"])).toThrow(/--path/);
    expect(() => parseArguments(["--delete-branch"])).toThrow(/--apply/);
  });
});

describe("parseLsofCwdPaths", () => {
  it("returns the cwd paths of readable processes", () => {
    expect(parseLsofCwdPaths("p1\nfcwd\nn/Users/a/wt\np2\nfcwd\nn/tmp\n")).toEqual([
      "/Users/a/wt",
      "/tmp",
    ]);
  });

  it("treats the result as unknown when any process cwd could not be read", () => {
    expect(
      parseLsofCwdPaths(
        "p1\nfcwd\nn/Users/a/wt\np2047\nfcwd\nn/proc/2047/cwd (readlink: Permission denied)\n",
      ),
    ).toBeNull();
    expect(parseLsofCwdPaths("")).toBeNull();
  });

  it("keeps ordinary directory names that end with a parenthesized word", () => {
    expect(parseLsofCwdPaths("p1\nfcwd\nn/tmp/Backup (1)\np2\nfcwd\nn/Users/a/wt\n")).toEqual([
      "/tmp/Backup (1)",
      "/Users/a/wt",
    ]);
  });
});

describe("judgeIgnoredEntries", () => {
  it("accepts regenerable entries and reports everything else as local data", () => {
    expect(
      judgeIgnoredEntries(["node_modules/", ".husky/_/", ".tmp/", ".indexion/", "dist/"]),
    ).toEqual([]);
    expect(
      judgeIgnoredEntries([
        ".convex/",
        "e2e-results/",
        "node_modules/",
        ".env.local",
        ".env.local.e2e-isolated.bak",
      ]),
    ).toEqual([".env.local.e2e-isolated.bak"]);
  });
});

describe("runCleanup", GIT_FIXTURE_OPTIONS, () => {
  let root;
  let repo;
  let previewWorktree;
  let mergedPrs;
  let cwds;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(path.join(os.tmpdir(), "cleanup-worktrees-")));
    repo = path.join(root, "repo");
    previewWorktree = path.join(root, "preview");
    mergedPrs = {};
    cwds = [];
    mkdirSync(repo);
    git(repo, "init", "-q", "-b", "main");
    writeFileSync(path.join(repo, "README.md"), "# repo\n");
    writeFileSync(
      path.join(repo, ".gitignore"),
      ".env.local\n.env.*\n.convex/\ne2e-results\nnode_modules/\n.tmp/\n.husky/_/\n",
    );
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "init");
    git(repo, "worktree", "add", "-q", previewWorktree, "-b", "preview");
    writeFileSync(path.join(previewWorktree, ".env.local"), "CONVEX_URL=canonical\n");
  }, GIT_FIXTURE_TEST_TIMEOUT_MS);

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  /** Creates a task worktree whose branch is merged into main (fast-forward) by default. */
  function addTask(name, { merge = true, prHead = "head" } = {}) {
    const branch = `task/${name}`;
    const taskPath = path.join(root, name);
    git(repo, "worktree", "add", "-q", taskPath, "-b", branch);
    writeFileSync(path.join(taskPath, `${name}.txt`), `${name}\n`);
    git(taskPath, "add", ".");
    git(taskPath, "commit", "-q", "-m", `work ${name}`);
    const head = git(taskPath, "rev-parse", "HEAD").trim();
    if (merge) git(repo, "merge", "-q", "--ff-only", branch);
    if (prHead === "head") mergedPrs[branch] = [{ number: 1, headRefOid: head }];
    else if (prHead) mergedPrs[branch] = [{ number: 1, headRefOid: prHead }];
    return { branch, path: taskPath, head };
  }

  function run(args = [], overrides = {}) {
    const lines = [];
    const errors = [];
    const code = runCleanup({
      cwd: repo,
      options: parseArguments(args),
      env: {},
      listMergedPrs: (branch) => mergedPrs[branch] ?? [],
      listCwdPaths: () => cwds,
      log: (line) => lines.push(line),
      logError: (line) => errors.push(line),
      ...overrides,
    });
    return { code, lines, errors, output: lines.join("\n") };
  }

  const lineFor = (result, taskPath) =>
    result.lines.find((line) => line.startsWith(`${taskPath} `)) ?? "";

  it("reports ELIGIBLE for a clean merged worktree and removes nothing by default", () => {
    const task = addTask("done");
    const result = run();
    expect(result.code).toBe(0);
    expect(lineFor(result, task.path)).toContain("=> ELIGIBLE");
    expect(existsSync(task.path)).toBe(true);
    expect(git(repo, "branch", "--list", task.branch)).toContain(task.branch);
  });

  it("keeps a worktree with uncommitted changes", () => {
    const task = addTask("dirty");
    writeFileSync(path.join(task.path, "scratch.txt"), "wip\n");
    expect(lineFor(run(), task.path)).toContain("=> KEEP: 未コミットの変更");
  });

  it("keeps a worktree whose HEAD differs from the merged PR head", () => {
    const task = addTask("moved", { prHead: "0000000000000000000000000000000000000000" });
    expect(lineFor(run(), task.path)).toContain(
      "=> KEEP: HEADがマージ済みPRの最終HEADと一致しない",
    );
  });

  it("keeps a worktree without a merged PR", () => {
    const task = addTask("nopr", { prHead: null });
    expect(lineFor(run(), task.path)).toContain("=> KEEP: マージ済みPRが無い");
  });

  it("keeps a worktree used as a process cwd, including a subdirectory", () => {
    const task = addTask("busy");
    mkdirSync(path.join(task.path, "sub"));
    cwds = [path.join(task.path, "sub")];
    expect(lineFor(run(), task.path)).toContain("=> KEEP: 使用中");
  });

  it("does not treat a sibling directory with the same prefix as in use", () => {
    const task = addTask("pref");
    cwds = [`${task.path}-other`];
    expect(lineFor(run(), task.path)).toContain("=> ELIGIBLE");
  });

  it("keeps a worktree when the process check is unavailable", () => {
    const task = addTask("unknown");
    const result = run([], { listCwdPaths: () => null });
    expect(result.code).toBe(0);
    expect(lineFor(result, task.path)).toContain("=> KEEP: 未確認（使用中か確かめられない）");
  });

  it("fails and keeps the worktree when the PR lookup fails", () => {
    const task = addTask("ghfail");
    const result = run([], {
      listMergedPrs: () => {
        throw new Error("gh: not logged in");
      },
    });
    expect(result.code).toBe(1);
    expect(lineFor(result, task.path)).toContain("=> KEEP: 未確認（マージ済みPRを照合できない");
  });

  it("compares .env.local with the preview worktree's canonical file", () => {
    const same = addTask("envsame");
    const differs = addTask("envdiff");
    writeFileSync(path.join(same.path, ".env.local"), "CONVEX_URL=canonical\n");
    writeFileSync(path.join(differs.path, ".env.local"), "CONVEX_URL=local\n");
    const result = run();
    expect(lineFor(result, same.path)).toContain("=> ELIGIBLE");
    expect(lineFor(result, differs.path)).toContain("=> KEEP: .env.localが正本と違う");
  });

  it("keeps a worktree with .env.local when the canonical file cannot be read", () => {
    const task = addTask("nocanon");
    writeFileSync(path.join(task.path, ".env.local"), "CONVEX_URL=canonical\n");
    rmSync(path.join(previewWorktree, ".env.local"));
    expect(lineFor(run(), task.path)).toContain("=> KEEP: .env.localの正本を読めない");
  });

  it("keeps the worktree that holds the canonical .env.local", () => {
    const task = addTask("holder");
    writeFileSync(path.join(task.path, ".env.local"), "CONVEX_URL=canonical\n");
    const result = run([], {
      env: { KAKEIBO_E2E_ENV_CANONICAL: path.join(task.path, ".env.local") },
    });
    expect(lineFor(result, task.path)).toContain(
      "=> KEEP: .env.localの正本がこのworktreeの中にある",
    );
  });

  it("keeps a worktree with local data such as a left-over .env.local backup for a human decision", () => {
    const task = addTask("convex");
    writeFileSync(path.join(task.path, ".env.local.e2e-isolated.bak"), "CONVEX_DEPLOYMENT=dev:x\n");
    expect(lineFor(run(), task.path)).toContain("=> KEEP: 要判断");
    expect(lineFor(run(), task.path)).toContain(".env.local.e2e-isolated.bak");
  });

  it("treats the disposable isolated E2E backend (.convex/) and E2E output as regenerable", () => {
    // .env.local が無い（正本と違う設定でローカルConvexを開発に使っていない）worktreeの .convex/ は使い捨て
    const task = addTask("isolated");
    mkdirSync(path.join(task.path, ".convex", "local", "default"), { recursive: true });
    writeFileSync(path.join(task.path, ".convex", "local", "default", "db.sqlite3"), "data");
    mkdirSync(path.join(task.path, "e2e-results"));
    writeFileSync(path.join(task.path, "e2e-results", "results.json"), "{}");
    expect(lineFor(run(), task.path)).toContain("=> ELIGIBLE");
  });

  it("treats .convex/ of a local deployment as regenerable test data (2026-12-15 owner decision)", () => {
    // pnpm run dev のlocal deploymentのデータもローカルでのテスト用で、使い終わったら消してよい（オーナー決定）
    const local = "CONVEX_DEPLOYMENT=local:dev\n";
    writeFileSync(path.join(previewWorktree, ".env.local"), local);
    const task = addTask("localdev");
    writeFileSync(path.join(task.path, ".env.local"), local);
    mkdirSync(path.join(task.path, ".convex", "local", "default"), { recursive: true });
    writeFileSync(path.join(task.path, ".convex", "local", "default", "db.sqlite3"), "data");
    expect(lineFor(run(), task.path)).toContain("=> ELIGIBLE");
  });

  it("keeps the worktree when the canonical .env.local reaches into it through a symlink", () => {
    const task = addTask("linked");
    writeFileSync(path.join(task.path, ".env.local"), "CONVEX_URL=canonical\n");
    const link = path.join(root, "shared.env");
    symlinkSync(path.join(task.path, ".env.local"), link);
    const result = run([], { env: { KAKEIBO_E2E_ENV_CANONICAL: link } });
    expect(lineFor(result, task.path)).toContain(
      "=> KEEP: .env.localの正本がこのworktreeの中にある",
    );
  });

  it("allows regenerable ignored directories", () => {
    const task = addTask("cache");
    mkdirSync(path.join(task.path, "node_modules"));
    writeFileSync(path.join(task.path, "node_modules", "x.js"), "");
    mkdirSync(path.join(task.path, ".tmp"));
    writeFileSync(path.join(task.path, ".tmp", "note.md"), "");
    expect(lineFor(run(), task.path)).toContain("=> ELIGIBLE");
  });

  it("never lists the canonical worktree or the preview worktree as candidates", () => {
    addTask("only");
    const result = run();
    expect(result.lines.some((line) => line.startsWith(`${repo} `))).toBe(false);
    expect(result.lines.some((line) => line.startsWith(`${previewWorktree} `))).toBe(false);
  });

  it("keeps the canonical and preview worktrees even when named with --path", () => {
    const result = run(["--path", repo, "--path", previewWorktree, "--apply"]);
    expect(result.code).toBe(0);
    expect(lineFor(result, repo)).toContain("=> KEEP");
    expect(lineFor(result, previewWorktree)).toContain("=> KEEP");
    expect(existsSync(previewWorktree)).toBe(true);
  });

  it("narrows the targets with --path and rejects an unknown path", () => {
    const first = addTask("first");
    const second = addTask("second");
    const narrowed = run(["--path", first.path]);
    expect(narrowed.code).toBe(0);
    expect(lineFor(narrowed, first.path)).toContain("=> ELIGIBLE");
    expect(lineFor(narrowed, second.path)).toBe("");

    const unknown = run(["--path", path.join(root, "missing")]);
    expect(unknown.code).toBe(1);
    expect(unknown.errors.join("\n")).toContain("missing");
  });

  it("removes only ELIGIBLE worktrees with --apply and keeps the branches", () => {
    const eligible = addTask("gone");
    const dirty = addTask("stays");
    writeFileSync(path.join(dirty.path, "scratch.txt"), "wip\n");
    const before = git(repo, "status", "--porcelain");

    const result = run(["--apply"]);

    expect(result.code).toBe(0);
    expect(existsSync(eligible.path)).toBe(false);
    expect(existsSync(dirty.path)).toBe(true);
    expect(git(repo, "worktree", "list", "--porcelain")).not.toContain(eligible.path);
    expect(git(repo, "branch", "--list", eligible.branch)).toContain(eligible.branch);
    expect(git(repo, "status", "--porcelain")).toBe(before);
    expect(result.output).toContain(`REMOVED: ${eligible.path}`);
    expect(result.output).toContain("VERIFIED: ");
  });

  it("fails when the worktree directory is still there after git reported a removal", () => {
    const task = addTask("sticky");
    const realGit = (args, cwd) =>
      execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    // worktree remove が成功を返したのに消えていない状態を作る
    const result = run(["--apply"], {
      git: (args, cwd) =>
        args[0] === "worktree" && args[1] === "remove" ? "" : realGit(args, cwd),
    });
    expect(result.code).toBe(1);
    expect(existsSync(task.path)).toBe(true);
    expect(result.errors.join("\n")).toContain(`削除後もディレクトリが残っている: ${task.path}`);
  });

  it("deletes the local branch with --delete-branch and never touches remotes", () => {
    const task = addTask("branchy");
    const result = run(["--apply", "--delete-branch"]);
    expect(result.code).toBe(0);
    expect(git(repo, "branch", "--list", task.branch)).toBe("");
    expect(result.output).toContain(`BRANCH_DELETED: ${task.branch}`);
  });

  it("fails when the branch cannot be deleted with -d, without using -D", () => {
    const task = addTask("unmerged", { merge: false });
    const result = run(["--apply", "--delete-branch"]);
    expect(result.code).toBe(1);
    expect(existsSync(task.path)).toBe(false);
    expect(git(repo, "branch", "--list", task.branch)).toContain(task.branch);
    expect(result.errors.join("\n")).toContain(task.branch);
  });

  it("fails when the clone source's git status changes while applying", () => {
    const task = addTask("shifty");
    const result = run(["--apply"], {
      afterRemove: () => writeFileSync(path.join(repo, "stray.txt"), "x\n"),
    });
    expect(result.code).toBe(1);
    expect(existsSync(task.path)).toBe(false);
    expect(result.errors.join("\n")).toContain("clone元");
  });
});
