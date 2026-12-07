import { describe, expect, it } from "vitest";

import { decideEnvSync, planSetupSteps, spawnOptionsFor } from "./setup-worktree.mjs";

const labels = (options) => planSetupSteps(options).map((step) => step.label);

describe("planSetupSteps", () => {
  it("installs hooks before the final preflight, which checks them", () => {
    const steps = labels({ hasMise: true, hasIndexion: true });

    expect(steps.indexOf("git hooks")).toBeGreaterThan(steps.indexOf("pnpm install"));
    expect(steps.at(-1)).toBe("preflight");
    expect(planSetupSteps({ hasMise: true, hasIndexion: true }).at(-1).args).toContain(
      "--require-clean",
    );
  });

  it("skips optional tools that are not installed and keeps the required steps", () => {
    expect(labels({ hasMise: false, hasIndexion: false })).toEqual([
      "pnpm install",
      "git hooks",
      ".env.local",
      "preflight",
    ]);
  });

  it("keeps the hooks and the preflight when the .env.local copy is skipped", () => {
    expect(labels({ hasMise: false, hasIndexion: false, syncEnv: false })).toEqual([
      "pnpm install",
      "git hooks",
      "preflight",
    ]);
  });
});

describe("spawnOptionsFor", () => {
  it("uses a shell only for the Windows .cmd shims, not for node itself", () => {
    const [pnpmStep] = planSetupSteps({ hasMise: false, hasIndexion: false });
    const preflightStep = planSetupSteps({ hasMise: false, hasIndexion: false }).at(-1);

    expect(spawnOptionsFor(pnpmStep, "win32")).toEqual({ shell: true });
    expect(spawnOptionsFor(preflightStep, "win32")).toEqual({ shell: false });
    expect(spawnOptionsFor(pnpmStep, "darwin")).toEqual({ shell: false });
  });
});

describe("decideEnvSync", () => {
  const clone = { path: "/repo", branch: "preview" };
  const task = { path: "/wt/task", branch: "task/x" };
  const existing =
    (...files) =>
    (file) =>
      files.includes(file);

  it("syncs when the preview worktree or the clone root has a .env.local", () => {
    expect(
      decideEnvSync({ worktrees: [clone, task], exists: existing("/repo/.env.local") }),
    ).toEqual({ sync: true });
    expect(
      decideEnvSync({
        worktrees: [
          { path: "/repo", branch: "main" },
          { path: "/wt/preview", branch: "preview" },
          task,
        ],
        exists: existing("/repo/.env.local"),
      }),
    ).toEqual({ sync: true });
  });

  it("skips without a preview worktree or without any .env.local source", () => {
    expect(
      decideEnvSync({
        worktrees: [{ path: "/repo", branch: "main" }, task],
        exists: existing("/repo/.env.local"),
      }),
    ).toMatchObject({ sync: false });
    expect(decideEnvSync({ worktrees: [clone, task], exists: existing() })).toMatchObject({
      sync: false,
    });
  });

  it("always syncs an explicit canonical path, so that a wrong path still fails", () => {
    expect(
      decideEnvSync({
        canonicalOverride: "/nowhere/.env.local",
        worktrees: [task],
        exists: existing(),
      }),
    ).toEqual({ sync: true });
  });
});
