import { describe, expect, it } from "vitest";

import { planSetupSteps } from "./setup-worktree.mjs";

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
});
