import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { GIT_FIXTURE_OPTIONS } from "./helpers/git-fixture-test-timeout.mjs";
import {
  classifyChangedFiles,
  classifyPullRequest,
  isMetadataOnlyPath,
  isProcessOnlyPath,
  normalizeChangedPath,
  parseArguments,
  readChangedFiles,
  runE2ERelevanceCheck,
} from "./classify-e2e-relevance.mjs";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const E2E_WORKFLOW_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../.github/workflows/e2e.yml",
);

describe("E2E relevance path classification", () => {
  it("normalizes Windows separators and leading ./", () => {
    expect(normalizeChangedPath(".\\docs\\guide.md")).toBe("docs/guide.md");
  });

  it("recognizes documentation and process-only paths", () => {
    const processOnlyPaths = [
      "README.md",
      "docs/development-process.md",
      "skills/workspace-preflight/SKILL.md",
      ".husky/pre-commit",
      "scripts/check-task-worktree.mjs",
      "scripts/check-task-worktree.test.mjs",
      "scripts/collect-pr-findings.mjs",
      "scripts/collect-pr-findings.test.mjs",
      "scripts/setup-worktree.mjs",
      "scripts/wait-handoff-report.test.mjs",
      "scripts/check-merge-ready.mjs",
      "scripts/cleanup-worktrees.test.mjs",
      "scripts/promote-preview.mjs",
      "scripts/run-worker.mjs",
      "scripts/sync-preview.test.mjs",
      ".claude/skills/delivery-loop",
      ".claude/settings.json",
      ".claude/hooks/workspace-preflight.sh",
    ];

    for (const filePath of processOnlyPaths) {
      expect(isProcessOnlyPath(filePath), filePath).toBe(true);
    }
  });

  it("keeps runtime, workflow, and environment paths E2E relevant", () => {
    const runtimePaths = [
      "src/App.tsx",
      "convex/groups.ts",
      "e2e/group-access.spec.ts",
      ".github/workflows/e2e.yml",
      ".github/workflows/ci.yml",
      ".github/workflows/preview-deploy.yml",
      "package.json",
      "scripts/check-test-environment.mjs",
      "scripts/ensure-line-integration-mode.mjs",
      "scripts/start-local-convex.mjs",
      "scripts/sync-e2e-env.mjs",
      "scripts/classify-e2e-relevance.mjs",
      ".claude/settings.local.json",
      "unknown/config.yaml",
    ];

    for (const filePath of runtimePaths) {
      expect(isProcessOnlyPath(filePath), filePath).toBe(false);
    }
  });

  it("skips only when every changed path is process-only", () => {
    expect(
      classifyChangedFiles(["skills/workspace-preflight/SKILL.md", "docs/development-process.md"]),
    ).toMatchObject({
      runtimeRelevant: false,
      reason: "all_changed_paths_process_only",
    });
  });

  it("fails closed for a mixed or unknown change", () => {
    expect(
      classifyChangedFiles([
        "skills/workspace-preflight/SKILL.md",
        "src/App.tsx",
        "unknown/config.yaml",
      ]),
    ).toMatchObject({
      runtimeRelevant: true,
      reason: "runtime_relevant_path_detected",
      runtimeRelevantFiles: ["src/App.tsx", "unknown/config.yaml"],
    });
  });

  it("treats an empty diff as having no runtime-relevant paths", () => {
    expect(classifyChangedFiles([])).toMatchObject({
      runtimeRelevant: false,
      reason: "no_changed_paths",
    });
  });

  it("keeps classifier changes and workflow changes E2E relevant", () => {
    expect(isProcessOnlyPath("scripts/classify-e2e-relevance.mjs")).toBe(false);
    expect(isProcessOnlyPath(".github/workflows/e2e.yml")).toBe(false);
  });

  it("rejects test-pattern basenames inside metadata dirs (vitest discovers dot-dirs)", () => {
    for (const filePath of [
      ".husky/probe.test.mjs",
      ".husky/sub/probe.spec.ts",
      ".github/ISSUE_TEMPLATE/x.test.tsx",
      "docs/probe.test.cjs",
    ])
      expect(isMetadataOnlyPath(filePath), filePath).toBe(false);
    for (const filePath of [
      ".husky/pre-commit",
      ".github/ISSUE_TEMPLATE/bug.yml",
      "docs/x.test.md",
    ])
      expect(isMetadataOnlyPath(filePath), filePath).toBe(true);
    // public/ ships verbatim into the build output — a .md there is observable.
    expect(isMetadataOnlyPath("public/notes.md")).toBe(false);
  });
});

describe("E2E relevance for preview to main promotion", () => {
  it("skips a same-repository preview to main PR because the preview push runs the same E2E on the same commit", () => {
    expect(
      classifyPullRequest({
        baseRef: "main",
        headRef: "preview",
        changedPaths: ["src/App.tsx", "convex/schema.ts"],
      }),
    ).toMatchObject({
      runtimeRelevant: false,
      reason: "promotion_head_verified_by_preview_push",
      changedPaths: ["src/App.tsx", "convex/schema.ts"],
    });
  });

  it("keeps path classification for other base and head combinations", () => {
    expect(
      classifyPullRequest({
        baseRef: "main",
        headRef: "fix/hotfix",
        changedPaths: ["src/App.tsx"],
      }),
    ).toMatchObject({ runtimeRelevant: true, reason: "runtime_relevant_path_detected" });
    expect(
      classifyPullRequest({
        baseRef: "preview",
        headRef: "preview",
        changedPaths: ["src/App.tsx"],
      }),
    ).toMatchObject({ runtimeRelevant: true });
    expect(
      classifyPullRequest({
        baseRef: "main",
        headRef: "release/m16",
        changedPaths: ["src/App.tsx"],
      }),
    ).toMatchObject({ runtimeRelevant: true });
  });

  it("keeps path classification when the head ref is not given (fork PRs pass an empty head ref)", () => {
    expect(
      classifyPullRequest({ baseRef: "main", headRef: "", changedPaths: ["src/App.tsx"] }),
    ).toMatchObject({ runtimeRelevant: true });
    expect(classifyPullRequest({ changedPaths: ["src/App.tsx"] })).toMatchObject({
      runtimeRelevant: true,
    });
  });

  it("accepts optional base and head refs on the command line", () => {
    expect(
      parseArguments(["--base", SHA, "--head", SHA, "--base-ref", "main", "--head-ref", "preview"]),
    ).toMatchObject({ baseRef: "main", headRef: "preview" });
    expect(parseArguments(["--base", SHA, "--head", SHA, "--head-ref", ""])).toMatchObject({
      headRef: "",
    });
  });

  it("passes the head ref to the classifier only for same-repository PRs", () => {
    const workflow = readFileSync(E2E_WORKFLOW_PATH, "utf8");

    expect(workflow).toContain("BASE_REF: ${{ github.event.pull_request.base.ref }}");
    expect(workflow).toContain(
      "HEAD_REF: ${{ github.event.pull_request.head.repo.full_name == github.repository && github.event.pull_request.head.ref || '' }}",
    );
    expect(workflow).toContain('--base-ref "$BASE_REF" --head-ref "$HEAD_REF"');
  });
});

describe("E2E workflow classification contract", () => {
  it("runs the machine classifier before the existing matrix job", () => {
    const workflow = readFileSync(E2E_WORKFLOW_PATH, "utf8");

    expect(workflow).not.toContain("paths-ignore:");
    expect(workflow).toContain("classify-e2e-relevance.mjs");
    expect(workflow).toContain("fetch-depth: 0");
    expect(workflow).toContain("needs: classify");
    expect(workflow).toContain("needs.classify.outputs.runtime_relevant == 'true'");
    // backend はジョブ専用の使い捨て（#956）。共有dev直列化も draft gate も残さない。
    expect(workflow).toContain("e2e-${{ matrix.name }}-${{ github.event.pull_request.number }}");
    expect(workflow).toContain("cancel-in-progress: true");
    expect(workflow).toContain("start-ci-convex.mjs");
    expect(workflow).not.toContain("shared-dev");
    expect(workflow).not.toContain("github.event.pull_request.draft");
    expect(workflow).not.toContain("DEV_");
    expect(workflow).toContain("name: authenticated-1");
    expect(workflow).toContain("name: authenticated-2");
    expect(workflow).toContain("printf '%s\\n' \"- runtime_relevant: \\`$RUNTIME_RELEVANT\\`\"");
    expect(workflow).toContain("printf '%s\\n' \"- reason: \\`$REASON\\`\"");
    expect(workflow).toContain("printf '%s\\n' \"- changed_paths: \\`$CHANGED_COUNT\\`\"");
  });
});

describe("E2E relevance git and output helpers", () => {
  it("rejects non-commit SHA input before invoking git", () => {
    expect(() => readChangedFiles({ baseSha: "main", headSha: SHA })).toThrow(
      "base SHA must be a 40-character hexadecimal commit SHA",
    );
    expect(() => parseArguments(["--base", SHA, "--head", "bad"])).toThrow(
      "head SHA must be a 40-character hexadecimal commit SHA",
    );
    expect(parseArguments(["--base", SHA, "--head", SHA])).toMatchObject({
      baseSha: SHA,
      headSha: SHA,
      githubOutput: "",
    });
    expect(() => parseArguments(["--base", SHA, "--head", SHA, "--github-output"])).toThrow(
      "--github-output requires a non-empty path",
    );
    expect(parseArguments(["--", "--base", SHA, "--head", SHA])).toMatchObject({
      baseSha: SHA,
      headSha: SHA,
    });
  });

  it("reads a NUL-delimited diff and writes stable GitHub outputs", GIT_FIXTURE_OPTIONS, () => {
    const repository = mkdtempSync(path.join(os.tmpdir(), "e2e-relevance-check-"));
    try {
      execFileSync("git", ["init", "-q"], { cwd: repository });
      execFileSync("git", ["config", "user.name", "e2e-relevance-check"], { cwd: repository });
      execFileSync("git", ["config", "user.email", "e2e-relevance-check@example.invalid"], {
        cwd: repository,
      });
      writeFileSync(path.join(repository, "README.md"), "initial\n");
      execFileSync("git", ["add", "README.md"], { cwd: repository });
      execFileSync("git", ["commit", "-qm", "initial"], { cwd: repository });
      const baseSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: repository,
        encoding: "utf8",
      }).trim();

      mkdirSync(path.join(repository, "docs"));
      writeFileSync(path.join(repository, "docs", "notes.md"), "process-only\n");
      execFileSync("git", ["add", "docs/notes.md"], { cwd: repository });
      execFileSync("git", ["commit", "-qm", "docs"], { cwd: repository });
      const headSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: repository,
        encoding: "utf8",
      }).trim();
      const outputPath = path.join(repository, "github-output.txt");

      expect(readChangedFiles({ baseSha, headSha, cwd: repository })).toEqual(["docs/notes.md"]);
      expect(
        runE2ERelevanceCheck({
          baseSha,
          headSha,
          cwd: repository,
          githubOutput: outputPath,
        }),
      ).toMatchObject({
        runtimeRelevant: false,
        reason: "all_changed_paths_process_only",
      });
      expect(readFileSync(outputPath, "utf8")).toBe(
        "runtime_relevant=false\nreason=all_changed_paths_process_only\nchanged_count=1\n",
      );
    } finally {
      rmSync(repository, { recursive: true, force: true });
    }
  });
});
