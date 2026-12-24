import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";

const workflow = () => readFileSync(".github/workflows/production-release.yml", "utf8");

describe("production-release workflow", () => {
  test("preflight のコミットを候補・本番・リリースで共通利用する", () => {
    const { jobs } = parse(workflow());
    const preflight = jobs.preflight;
    const checkoutIndex = preflight.steps.findIndex((step: { uses?: string }) =>
      step.uses?.startsWith("actions/checkout@"),
    );
    const sourceIndex = preflight.steps.findIndex((step: { id?: string }) => step.id === "source");
    expect(sourceIndex).toBeGreaterThan(checkoutIndex);
    expect(sourceIndex).toBeLessThan(
      preflight.steps.findIndex((step: { name?: string }) => step.name === "Test"),
    );
    expect(preflight.steps[checkoutIndex].with.ref).toBe("${{ env.SOURCE_REF }}");
    expect(preflight.steps[sourceIndex].run).toContain("git rev-parse HEAD");
    expect(preflight.steps[sourceIndex].run).toContain("source_sha=${SOURCE_SHA}");
    expect(preflight.outputs.source_sha).toBe("${{ steps.source.outputs.source_sha }}");
    expect(preflight.env.SOURCE_REF).toBe(
      "${{ github.event_name == 'push' && github.sha || inputs.source_ref }}",
    );
    expect(
      preflight.steps.find((step: { name?: string }) => step.name === "Generate product updates")
        .env.SOURCE_REF,
    ).toBe("${{ steps.source.outputs.source_sha }}");
    for (const job of [jobs["release-candidate"], jobs.production]) {
      expect(job.env.SOURCE_REF).toBe("${{ needs.preflight.outputs.source_sha }}");
      for (const step of job.steps.filter((step: { uses?: string }) =>
        step.uses?.startsWith("actions/checkout@"),
      )) {
        expect(step.with.ref).toBe("${{ needs.preflight.outputs.source_sha }}");
      }
    }
    expect(
      jobs.production.steps.find((step: { name?: string }) => step.name === "Create GitHub Release")
        .run,
    ).toContain('--target "${SOURCE_REF}"');
  });

  test("requires manual dispatch for an approved source ref", () => {
    const yaml = workflow();

    expect(yaml).toContain("workflow_dispatch:");
    expect(yaml).toContain("source_ref:");
    expect(yaml).toContain("preview_confirmed:");
    expect(yaml).toContain("db_schema_change_check:");
    expect(yaml).toContain("main|release/*");
  });

  test("guards production deployment with the GitHub production environment", () => {
    const yaml = workflow();

    expect(yaml).toContain("environment: production");
    expect(yaml).toContain("concurrency:");
    expect(yaml).toContain("group: production-release");
    expect(yaml).toContain("cancel-in-progress: false");
  });

  test("runs Vercel Preview smoke E2E before the production deploy job", () => {
    const yaml = workflow();
    const releaseCandidateIndex = yaml.indexOf("Vercel release candidate E2E");
    const productionIndex = yaml.indexOf("name: Deploy Production");

    expect(releaseCandidateIndex).toBeGreaterThan(-1);
    expect(productionIndex).toBeGreaterThan(releaseCandidateIndex);
    expect(yaml).toContain("environment: Preview");
    expect(yaml).toContain("run: pnpm run e2e:smoke --project=chromium");
    expect(yaml).not.toContain("run: pnpm run e2e:smoke -- --project=chromium");
    expect(yaml).toContain("E2E_BASE_URL: ${{ steps.vercel.outputs.url }}");
    expect(yaml).toContain(
      "PLAYWRIGHT_BYPASS_SECRET: ${{ secrets.VERCEL_AUTOMATION_BYPASS_SECRET }}",
    );
    expect(yaml).toContain("needs: [release-candidate, preflight]");
  });

  test("候補 smoke の成否にかかわらず、ゲートに影響させずレポートを集計する", () => {
    const steps = parse(workflow()).jobs["release-candidate"].steps;
    const smoke = steps.findIndex(
      (step: { name: string }) => step.name === "Run Vercel release candidate smoke E2E",
    );
    expect(smoke).toBeGreaterThanOrEqual(0);
    expect(steps[smoke]["continue-on-error"]).toBeUndefined();
    expect(steps[smoke + 1]).toMatchObject({
      name: "Report flaky tests",
      if: "always()",
      "continue-on-error": true,
      run: 'node scripts/report-flaky-e2e.mjs >> "$GITHUB_STEP_SUMMARY"',
    });
  });

  test("候補ビルドが使った Convex URL を smoke E2E に渡す", () => {
    const steps: { name?: string; run?: string }[] =
      parse(workflow()).jobs["release-candidate"].steps;
    const buildIndex = steps.findIndex(
      (step) => step.name === "Build Convex staging and Vercel release candidate",
    );
    const smokeIndex = steps.findIndex(
      (step) => step.name === "Run Vercel release candidate smoke E2E",
    );

    expect(buildIndex).toBeGreaterThan(-1);
    expect(smokeIndex).toBeGreaterThan(buildIndex);
    expect(steps[buildIndex].run).toContain("--cmd-url-env-var-name VITE_CONVEX_URL");
    expect(steps[buildIndex].run).toContain(
      'echo "VITE_CONVEX_URL=$VITE_CONVEX_URL" >> "$GITHUB_ENV"',
    );
  });

  test("deploys Convex production before Vercel production and records smoke results", () => {
    const yaml = workflow();
    const convexIndex = yaml.indexOf("Deploy Convex Production");
    const vercelIndex = yaml.indexOf("Deploy Vercel Production");
    const smokeIndex = yaml.indexOf("PROD smoke checklist");
    const summaryIndex = yaml.indexOf("Write release summary");

    expect(convexIndex).toBeGreaterThan(-1);
    expect(vercelIndex).toBeGreaterThan(convexIndex);
    expect(smokeIndex).toBeGreaterThan(vercelIndex);
    expect(summaryIndex).toBeGreaterThan(smokeIndex);
  });

  test("revalidates the production HTML and verifies the deployed title", () => {
    const yaml = workflow();

    expect(yaml).toContain('--header "Cache-Control: no-cache"');
    expect(yaml).toContain('expected_title="$(sed');
    expect(yaml).toContain('deployed_title="$(sed');
    expect(yaml).toContain('[ "$deployed_title" != "$expected_title" ]');
    expect(yaml).toContain("PROD_TITLE: ${{ steps.smoke.outputs.title }}");
    expect(yaml).toContain('echo "| PROD title | $PROD_TITLE |"');
    expect(yaml).not.toContain('echo "| PROD title | ${{ steps.smoke.outputs.title }} |"');
  });

  test("generates APP_VERSION from the Asia/Tokyo date and run number", () => {
    const yaml = workflow();

    expect(yaml).toContain("TZ=Asia/Tokyo");
    expect(yaml).toContain("GITHUB_RUN_NUMBER");
    expect(yaml).toContain("app_version=");
    expect(yaml).toContain("published_at=");
  });

  test("generates product updates in preflight before the production deploy job", () => {
    const yaml = workflow();
    const generateIndex = yaml.indexOf("Generate product updates");
    const productionIndex = yaml.indexOf("name: Deploy Production");
    const uploadIndex = yaml.indexOf("Upload product updates artifact");
    const downloadIndex = yaml.indexOf("Download product updates artifact");

    expect(generateIndex).toBeGreaterThan(-1);
    expect(generateIndex).toBeLessThan(productionIndex);
    expect(uploadIndex).toBeGreaterThan(generateIndex);
    expect(uploadIndex).toBeLessThan(productionIndex);
    expect(downloadIndex).toBeGreaterThan(productionIndex);
    expect(yaml).toContain("fetch-depth: 0");
    expect(yaml).toContain("pull-requests: read");
    expect(yaml).toContain("actions/upload-artifact@");
    expect(yaml).toContain("actions/download-artifact@");
    // .tmp/ は hidden dir のため artifact 対象外になる。除外されると本番jobが current-release.json を参照できず壊れる
    expect(yaml).toContain("include-hidden-files: true");
  });

  test("creates a GitHub Release with a product-updates.json asset after smoke", () => {
    const yaml = workflow();
    const smokeIndex = yaml.indexOf("PROD smoke checklist");
    const releaseIndex = yaml.indexOf("Create GitHub Release");
    const summaryIndex = yaml.indexOf("Write release summary");

    expect(yaml).toContain("app-v");
    expect(yaml).toContain("product-updates.json");
    expect(yaml).toContain("#product-updates.json");
    expect(releaseIndex).toBeGreaterThan(smokeIndex);
    expect(summaryIndex).toBeGreaterThan(releaseIndex);
  });

  test("revalidates the deployed app version in PROD smoke", () => {
    const yaml = workflow();

    expect(yaml).toContain("app-version");
    expect(yaml).toContain("expected_app_version=");
    expect(yaml).toContain("deployed_app_version=");
    expect(yaml).toContain("PROD_APP_VERSION: ${{ steps.smoke.outputs.app_version }}");
  });

  test("grants contents write permission for GitHub releases", () => {
    const yaml = workflow();

    expect(yaml).toContain("contents: write");
  });

  test("does not depend on an OpenAI API key for product updates", () => {
    const yaml = workflow();
    const generator = readFileSync("scripts/generate-product-updates.ts", "utf8");

    expect(yaml).not.toContain("PRODUCT_UPDATE_OPENAI_API_KEY");
    expect(yaml).not.toContain("OPENAI_API_KEY");
    expect(generator).not.toContain("openai.com");
    expect(generator).not.toContain("OPENAI_API_KEY");
  });

  test("fails product update generation on errors instead of silently falling back", () => {
    const generator = readFileSync("scripts/generate-product-updates.ts", "utf8");

    expect(generator).not.toContain("Product update generation warning");
    expect(generator).not.toContain("skipped_no_api_key");
    expect(generator).toContain("SOURCE_REF をコミットSHAへ解決できません");
    expect(generator).toContain("pullRequestDecisions");
  });

  test("collects source pull requests from the commit range, not the merge PR body", () => {
    const generator = readFileSync("scripts/generate-product-updates.ts", "utf8");

    expect(generator).toContain("classifyCommitSubjects");
    expect(generator).toContain("collectPullRequestDecisions");
    expect(generator).toContain("filterUnpublishedPullRequests(records, pastUpdates)");
    expect(generator).toContain("fetchMergedPullsForCommit");
  });

  test("preserves release_note workflow input and RELEASE_NOTE for GitHub releases", () => {
    const yaml = workflow();

    expect(yaml).toContain("release_note:");
    expect(yaml).toContain("RELEASE_NOTE:");
    expect(yaml).toContain("--notes-file /tmp/release-notes.md");
  });
});
