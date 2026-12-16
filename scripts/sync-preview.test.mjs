import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { GIT_FIXTURE_OPTIONS } from "./helpers/git-fixture-test-timeout.mjs";
import {
  EXCLUDED_DIRECTORIES,
  isExcludedPath,
  parseStatusZ,
  parseWorktrees,
  pathsOverlap,
  runGit,
  runSyncPreview,
} from "./sync-preview.mjs";

const roots = [];

beforeAll(() => {
  vi.stubEnv("GIT_CONFIG_GLOBAL", os.devNull);
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
  vi.stubEnv("GIT_AUTHOR_NAME", "test");
  vi.stubEnv("GIT_AUTHOR_EMAIL", "test@example.com");
  vi.stubEnv("GIT_COMMITTER_NAME", "test");
  vi.stubEnv("GIT_COMMITTER_EMAIL", "test@example.com");
});

afterAll(() => {
  vi.unstubAllEnvs();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
}

function write(file, content) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function commitFile(repo, relative, content, message) {
  write(path.join(repo, relative), content);
  git(repo, "add", "--", relative);
  git(repo, "commit", "-m", message);
}

/**
 * bare remote + `preview` を checkout した worktree + remote へ push する pusher を作る。
 * preview worktree は clone元（main）とは別 path に置く（実運用の kakeibo-worktrees/preview と同じ形）。
 */
function createFixture() {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), "sync-preview-")));
  roots.push(root);
  const remote = path.join(root, "remote.git");
  const pusher = path.join(root, "pusher");
  const clone = path.join(root, "clone");
  const previewWorktree = path.join(root, "preview-wt");

  git(root, "init", "--bare", "-b", "main", remote);
  git(root, "clone", remote, pusher);
  git(pusher, "checkout", "-b", "main");
  commitFile(pusher, ".gitignore", ".env.local\nnode_modules/\n", "chore: gitignore");
  commitFile(pusher, "src/a.txt", "a\n", "feat: a");
  commitFile(pusher, "README.md", "readme\n", "docs: readme");
  git(pusher, "push", "origin", "main");
  git(pusher, "checkout", "-b", "preview");
  git(pusher, "push", "origin", "preview");

  git(root, "clone", remote, clone);
  git(clone, "worktree", "add", previewWorktree, "preview");

  return {
    root,
    clone,
    previewWorktree,
    pushToPreview(relative, content, message = "feat: update") {
      commitFile(pusher, relative, content, message);
      git(pusher, "push", "origin", "preview");
    },
  };
}

function run(fixture, options = {}) {
  return runSyncPreview({ cwd: fixture.clone, ...options });
}

describe("parseWorktrees", () => {
  it("reads path and branch from porcelain output", () => {
    const output = [
      "worktree /repo",
      "HEAD aaa",
      "branch refs/heads/main",
      "",
      "worktree /repo-wt/preview",
      "HEAD bbb",
      "branch refs/heads/preview",
      "",
      "worktree /repo-wt/detached",
      "HEAD ccc",
      "detached",
      "",
    ].join("\n");

    expect(parseWorktrees(output)).toEqual([
      { path: "/repo", branch: "main" },
      { path: "/repo-wt/preview", branch: "preview" },
      { path: "/repo-wt/detached", branch: null },
    ]);
  });
});

describe("parseStatusZ", () => {
  it("returns every path including both sides of a rename and trims directory slashes", () => {
    const output = [
      " M src/a.txt",
      "?? notes.txt",
      "!! .env.local",
      "?? scratch/",
      "R  new name.txt",
      "old name.txt",
      "",
    ].join("\0");

    expect(parseStatusZ(output).map((entry) => entry.path)).toEqual([
      "src/a.txt",
      "notes.txt",
      ".env.local",
      "scratch",
      "new name.txt",
      "old name.txt",
    ]);
  });
});

describe("pathsOverlap", () => {
  it("matches equal paths and directory prefixes in both directions only", () => {
    expect(pathsOverlap("src/a.txt", "src/a.txt")).toBe(true);
    expect(pathsOverlap("docs", "docs/guide/a.md")).toBe(true);
    expect(pathsOverlap("docs/guide/a.md", "docs")).toBe(true);
    expect(pathsOverlap("docs", "docs-extra/a.md")).toBe(false);
    expect(pathsOverlap("src/a.txt", "src/b.txt")).toBe(false);
  });
});

describe("isExcludedPath", () => {
  it("excludes the generated directories and what is under them", () => {
    expect(EXCLUDED_DIRECTORIES).toContain("node_modules");
    expect(isExcludedPath("node_modules")).toBe(true);
    expect(isExcludedPath("node_modules/pkg/index.js")).toBe(true);
    expect(isExcludedPath(".husky/_")).toBe(true);
    expect(isExcludedPath(".husky/pre-push")).toBe(false);
    expect(isExcludedPath("distribution/a.txt")).toBe(false);
  });
});

describe("runSyncPreview", GIT_FIXTURE_OPTIONS, () => {
  it("fast-forwards and keeps untracked, ignored and staged files when nothing overlaps", () => {
    const fixture = createFixture();
    const wt = fixture.previewWorktree;
    write(path.join(wt, "notes.txt"), "mine\n");
    write(path.join(wt, ".env.local"), "SECRET=1\n");
    write(path.join(wt, "scratch/deep/file.txt"), "deep\n");
    write(path.join(wt, "node_modules/pkg/index.js"), "generated\n");
    write(path.join(wt, "README.md"), "readme edited\n");
    git(wt, "add", "--", "README.md");
    const indexBefore = git(wt, "ls-files", "-s", "--", "README.md");
    fixture.pushToPreview("src/b.txt", "b\n");
    const remoteHead = git(fixture.clone, "ls-remote", "origin", "refs/heads/preview").split(
      /\s/,
    )[0];

    const result = run(fixture);

    expect(result.status).toBe("PASS");
    expect(result.exitCode).toBe(0);
    expect(git(wt, "rev-parse", "HEAD")).toBe(remoteHead);
    expect(readFileSync(path.join(wt, "src/b.txt"), "utf8")).toBe("b\n");
    expect(readFileSync(path.join(wt, "notes.txt"), "utf8")).toBe("mine\n");
    expect(readFileSync(path.join(wt, ".env.local"), "utf8")).toBe("SECRET=1\n");
    expect(readFileSync(path.join(wt, "scratch/deep/file.txt"), "utf8")).toBe("deep\n");
    expect(readFileSync(path.join(wt, "README.md"), "utf8")).toBe("readme edited\n");
    expect(git(wt, "ls-files", "-s", "--", "README.md")).toBe(indexBefore);
    expect(git(wt, "rev-list", "--left-right", "--count", "preview...origin/preview")).toBe("0\t0");
    expect(result.lines.join("\n")).toContain("node_modules");
  });

  it("stops before merging when an unstaged change in the first status entry overlaps the incoming change", () => {
    // status -z の先頭が " M"（未ステージ）のとき、出力を trim すると path の1文字目が欠けて重なりを見逃していた
    const fixture = createFixture();
    const wt = fixture.previewWorktree;
    write(path.join(wt, "README.md"), "readme edited locally\n");
    fixture.pushToPreview("README.md", "readme from remote\n");
    const headBefore = git(wt, "rev-parse", "HEAD");

    const result = run(fixture, { dryRun: true });

    expect(result.status).toBe("STOP");
    expect(result.lines.join("\n")).toContain("README.md");
    expect(git(wt, "rev-parse", "HEAD")).toBe(headBefore);
  });

  it("does not move HEAD with --dry-run and still reports the judgement", () => {
    const fixture = createFixture();
    const wt = fixture.previewWorktree;
    const headBefore = git(wt, "rev-parse", "HEAD");
    fixture.pushToPreview("src/b.txt", "b\n");

    const result = run(fixture, { dryRun: true });

    expect(result.status).toBe("PASS");
    expect(result.reason).toContain("dry-run");
    expect(git(wt, "rev-parse", "HEAD")).toBe(headBefore);
    expect(existsSync(path.join(wt, "src/b.txt"))).toBe(false);
  });

  it("stops when the local preview has its own commit and is not an ancestor of origin/preview", () => {
    const fixture = createFixture();
    const wt = fixture.previewWorktree;
    commitFile(wt, "local.txt", "local\n", "feat: local only");
    const headBefore = git(wt, "rev-parse", "HEAD");
    fixture.pushToPreview("src/b.txt", "b\n");

    const result = run(fixture);

    expect(result.status).toBe("STOP");
    expect(result.exitCode).toBe(1);
    expect(result.reason).toContain("fast-forward");
    expect(git(wt, "rev-parse", "HEAD")).toBe(headBefore);
  });

  it("stops without touching the file when the incoming change overlaps an untracked path", () => {
    const fixture = createFixture();
    const wt = fixture.previewWorktree;
    write(path.join(wt, "src/new.txt"), "mine\n");
    write(path.join(wt, "docs/draft.md"), "draft\n");
    const headBefore = git(wt, "rev-parse", "HEAD");
    fixture.pushToPreview("src/new.txt", "theirs\n");

    const fileResult = run(fixture);
    expect(fileResult.status).toBe("STOP");
    expect(fileResult.reason).toContain("src/new.txt");
    expect(readFileSync(path.join(wt, "src/new.txt"), "utf8")).toBe("mine\n");
    expect(git(wt, "rev-parse", "HEAD")).toBe(headBefore);

    rmSync(path.join(wt, "src/new.txt"));
    fixture.pushToPreview("docs/other.md", "other\n");
    const directoryResult = run(fixture);
    expect(directoryResult.status).toBe("STOP");
    expect(directoryResult.reason).toContain("docs");
    expect(readFileSync(path.join(wt, "docs/draft.md"), "utf8")).toBe("draft\n");
    expect(git(wt, "rev-parse", "HEAD")).toBe(headBefore);
  });

  it("stops while a rebase is in progress", () => {
    const fixture = createFixture();
    const wt = fixture.previewWorktree;
    const rebaseDir = path.resolve(wt, git(wt, "rev-parse", "--git-path", "rebase-merge"));
    mkdirSync(rebaseDir, { recursive: true });
    const headBefore = git(wt, "rev-parse", "HEAD");
    fixture.pushToPreview("src/b.txt", "b\n");

    const result = run(fixture);

    expect(result.status).toBe("STOP");
    expect(result.reason).toContain("rebase-merge");
    expect(git(wt, "rev-parse", "HEAD")).toBe(headBefore);
  });

  it("stops when no worktree has preview checked out", () => {
    const fixture = createFixture();
    git(fixture.clone, "worktree", "remove", "--force", fixture.previewWorktree);

    const result = run(fixture);

    expect(result.status).toBe("STOP");
    expect(result.reason).toContain("preview");
  });

  it("rejects --worktree that is not the preview worktree", () => {
    const fixture = createFixture();

    const result = run(fixture, { worktree: fixture.clone });

    expect(result.status).toBe("STOP");
    expect(result.reason).toContain(fixture.clone);
  });

  it("stops and reports the difference when a protected file changed during the sync", () => {
    const fixture = createFixture();
    const wt = fixture.previewWorktree;
    write(path.join(wt, "notes.txt"), "mine\n");
    fixture.pushToPreview("src/b.txt", "b\n");
    const tamperingGit = (args, options) => {
      const result = runGit(args, options);
      if (args[0] === "merge") writeFileSync(path.join(wt, "notes.txt"), "changed\n");
      return result;
    };

    const result = run(fixture, { git: tamperingGit });

    expect(result.status).toBe("STOP");
    expect(result.reason).toContain("照合");
    expect(result.lines.join("\n")).toContain("notes.txt");
  });
});
