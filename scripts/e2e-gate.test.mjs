import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { EXPECTED_E2E_JOB_NAMES, evaluateE2EGate, renderGateSummary } from "./e2e-gate.mjs";

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "e2e-gate.mjs");

describe("evaluateE2EGate", () => {
  it("classifyが成功し、e2eがsuccessまたはskippedなら成功する", () => {
    expect(
      evaluateE2EGate({
        classifyResult: "success",
        e2eResult: "success",
        jobs: [
          { name: "E2E (Playwright / Chromium / public)", conclusion: "success" },
          { name: "E2E (Playwright / Chromium / authenticated-1)", conclusion: "success" },
          { name: "E2E (Playwright / Chromium / authenticated-2)", conclusion: "success" },
        ],
      }).passed,
    ).toBe(true);
    expect(evaluateE2EGate({ classifyResult: "success", e2eResult: "skipped" }).passed).toBe(true);
  });

  it("e2eがfailure・cancelledなら失敗する", () => {
    for (const e2eResult of ["failure", "cancelled"]) {
      const result = evaluateE2EGate({ classifyResult: "success", e2eResult });
      expect(result.passed, e2eResult).toBe(false);
      expect(result.reason).toContain(e2eResult);
    }
  });

  it("classifyが成功以外なら、e2eがskippedでも失敗する", () => {
    for (const classifyResult of ["failure", "cancelled", "skipped"]) {
      const result = evaluateE2EGate({ classifyResult, e2eResult: "skipped" });
      expect(result.passed, classifyResult).toBe(false);
      expect(result.reason).toContain("classify");
    }
  });

  it("未知・欠落した結果は失敗に倒す", () => {
    expect(evaluateE2EGate({ classifyResult: "success", e2eResult: "" }).passed).toBe(false);
    expect(evaluateE2EGate({ classifyResult: undefined, e2eResult: "success" }).passed).toBe(false);
  });

  it("summaryに結果と理由を含める", () => {
    const summary = renderGateSummary(
      { classifyResult: "success", e2eResult: "failure" },
      evaluateE2EGate({ classifyResult: "success", e2eResult: "failure" }),
    );
    expect(summary).toContain("E2E gate");
    expect(summary).toContain("failure");
  });
});

describe("evaluateE2EGate with matrix jobs", () => {
  const job = (name, conclusion) => ({ name: `E2E (Playwright / Chromium / ${name})`, conclusion });
  const evaluate = (e2eResult, jobs) =>
    evaluateE2EGate({ classifyResult: "success", e2eResult, jobs });

  it("e2eがsuccessでも、authenticated shardのどちらかがfailureなら失敗する（片方の再実行対策）", () => {
    const failedShard1 = evaluate("success", [
      job("public", "success"),
      job("authenticated-1", "failure"),
      job("authenticated-2", "success"),
    ]);
    expect(failedShard1.passed).toBe(false);
    expect(failedShard1.reason).toContain("E2E (Playwright / Chromium / authenticated-1)");

    const failedShard2 = evaluate("success", [
      job("public", "success"),
      job("authenticated-1", "success"),
      job("authenticated-2", "failure"),
    ]);
    expect(failedShard2.passed).toBe(false);
    expect(failedShard2.reason).toContain("E2E (Playwright / Chromium / authenticated-2)");
  });

  it("対象jobがすべてsuccessなら成功する", () => {
    expect(
      evaluate("success", [
        job("public", "success"),
        job("authenticated-1", "success"),
        job("authenticated-2", "success"),
      ]).passed,
    ).toBe(true);
  });

  it("cancelledを含めば失敗する", () => {
    expect(
      evaluate("success", [
        job("public", "success"),
        job("authenticated-1", "success"),
        job("authenticated-2", "cancelled"),
      ]).passed,
    ).toBe(false);
  });

  it("対象jobが0件、またはjobs未取得は失敗する（fail closed）", () => {
    const emptyJobs = evaluate("success", []);
    expect(emptyJobs.passed).toBe(false);
    expect(emptyJobs.reason).toContain("E2E (Playwright / Chromium / public)");
    expect(emptyJobs.reason).toContain("E2E (Playwright / Chromium / authenticated-1)");
    expect(emptyJobs.reason).toContain("E2E (Playwright / Chromium / authenticated-2)");
    const emptySummary = renderGateSummary(
      { classifyResult: "success", e2eResult: "success", jobs: [] },
      emptyJobs,
    );
    expect(emptySummary).toContain("E2E (Playwright / Chromium / public)");
    expect(emptySummary).toContain("E2E (Playwright / Chromium / authenticated-1)");
    expect(emptySummary).toContain("E2E (Playwright / Chromium / authenticated-2)");

    const otherJobsOnly = evaluate("success", [
      { name: "Classify E2E relevance", conclusion: "success" },
    ]);
    expect(otherJobsOnly.passed).toBe(false);
    expect(otherJobsOnly.reason).toContain("E2E (Playwright / Chromium / public)");
    expect(otherJobsOnly.reason).toContain("E2E (Playwright / Chromium / authenticated-1)");
    expect(otherJobsOnly.reason).toContain("E2E (Playwright / Chromium / authenticated-2)");
    const otherJobsSummary = renderGateSummary(
      {
        classifyResult: "success",
        e2eResult: "success",
        jobs: [{ name: "Classify E2E relevance", conclusion: "success" }],
      },
      otherJobsOnly,
    );
    expect(otherJobsSummary).toContain("E2E (Playwright / Chromium / public)");
    expect(otherJobsSummary).toContain("E2E (Playwright / Chromium / authenticated-1)");
    expect(otherJobsSummary).toContain("E2E (Playwright / Chromium / authenticated-2)");

    expect(evaluate("success", undefined).passed).toBe(false);
  });

  it("skippedはjobsに関係なく成功する", () => {
    expect(evaluate("skipped", []).passed).toBe(true);
    expect(evaluate("skipped", undefined).passed).toBe(true);
  });

  it("classifyが失敗ならjobsがsuccessでも失敗する", () => {
    expect(
      evaluateE2EGate({
        classifyResult: "failure",
        e2eResult: "success",
        jobs: [job("public", "success")],
      }).passed,
    ).toBe(false);
  });

  it("期待jobの一部（2つのshardのどちらかを含む）が欠けていれば失敗し、欠けたjob名を理由とsummaryに出す", () => {
    const missingShard1 = evaluate("success", [
      job("public", "success"),
      job("authenticated-2", "success"),
    ]);
    expect(missingShard1.passed).toBe(false);
    expect(missingShard1.reason).toContain("E2E (Playwright / Chromium / authenticated-1)");
    expect(
      renderGateSummary(
        {
          classifyResult: "success",
          e2eResult: "success",
          jobs: [job("public", "success"), job("authenticated-2", "success")],
        },
        missingShard1,
      ),
    ).toContain("E2E (Playwright / Chromium / authenticated-1)");

    const missingShard2 = evaluate("success", [
      job("public", "success"),
      job("authenticated-1", "success"),
    ]);
    expect(missingShard2.passed).toBe(false);
    expect(missingShard2.reason).toContain("E2E (Playwright / Chromium / authenticated-2)");
    expect(
      renderGateSummary(
        {
          classifyResult: "success",
          e2eResult: "success",
          jobs: [job("public", "success"), job("authenticated-1", "success")],
        },
        missingShard2,
      ),
    ).toContain("E2E (Playwright / Chromium / authenticated-2)");

    const missingPublic = evaluate("success", [
      job("authenticated-1", "success"),
      job("authenticated-2", "success"),
    ]);
    expect(missingPublic.passed).toBe(false);
    expect(missingPublic.reason).toContain("E2E (Playwright / Chromium / public)");
  });

  it("summaryにjobごとの名前とconclusionを出す", () => {
    const jobs = [
      job("public", "success"),
      job("authenticated-1", "success"),
      job("authenticated-2", "failure"),
    ];
    const results = { classifyResult: "success", e2eResult: "success", jobs };
    const summary = renderGateSummary(results, evaluateE2EGate(results));
    expect(summary).toContain("E2E (Playwright / Chromium / authenticated-2)");
    expect(summary).toContain("failure");
  });
});

describe("e2e-gate CLI", () => {
  const run = (env, jobsContent) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "e2e-gate-"));
    const summaryPath = path.join(dir, "summary.md");
    try {
      const jobsPath = path.join(dir, "jobs.ndjson");
      if (jobsContent !== undefined) writeFileSync(jobsPath, jobsContent);
      let status = 0;
      try {
        execFileSync("node", [SCRIPT], {
          env: {
            PATH: process.env.PATH,
            ...env,
            E2E_JOBS_FILE: jobsPath,
            GITHUB_STEP_SUMMARY: summaryPath,
          },
          stdio: "pipe",
        });
      } catch (error) {
        status = error.status;
      }
      let summary = "";
      try {
        summary = readFileSync(summaryPath, "utf8");
      } catch {
        // summaryが書かれない場合は空のまま
      }
      return { status, summary };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("成功時は終了コード0でsummaryを書く", () => {
    const { status, summary } = run({ CLASSIFY_RESULT: "success", E2E_RESULT: "skipped" });
    expect(status).toBe(0);
    expect(summary).toContain("skipped");
  });

  const ndjson = (...rows) => rows.map((row) => JSON.stringify(row)).join("\n");

  it("e2eがsuccessでjobsがすべてsuccessなら終了コード0", () => {
    const jobs = ndjson(
      { name: "E2E (Playwright / Chromium / public)", conclusion: "success" },
      { name: "E2E (Playwright / Chromium / authenticated-1)", conclusion: "success" },
      { name: "E2E (Playwright / Chromium / authenticated-2)", conclusion: "success" },
    );
    expect(run({ CLASSIFY_RESULT: "success", E2E_RESULT: "success" }, jobs).status).toBe(0);
  });

  it("e2eがsuccessでもjobsにfailureがあれば終了コード1", () => {
    const jobs = ndjson(
      { name: "E2E (Playwright / Chromium / public)", conclusion: "success" },
      { name: "E2E (Playwright / Chromium / authenticated-1)", conclusion: "success" },
      { name: "E2E (Playwright / Chromium / authenticated-2)", conclusion: "failure" },
    );
    expect(run({ CLASSIFY_RESULT: "success", E2E_RESULT: "success" }, jobs).status).toBe(1);
  });

  it("jobs一覧を読めない・壊れているときは（skipped以外）終了コード1", () => {
    expect(run({ CLASSIFY_RESULT: "success", E2E_RESULT: "success" }).status).toBe(1);
    expect(run({ CLASSIFY_RESULT: "success", E2E_RESULT: "success" }, "{not json").status).toBe(1);
  });

  it("期待jobが欠けているときは終了コード1でsummaryに欠けたjob名を書く", () => {
    const jobs = ndjson(
      { name: "E2E (Playwright / Chromium / public)", conclusion: "success" },
      { name: "E2E (Playwright / Chromium / authenticated-1)", conclusion: "success" },
    );
    const { status, summary } = run({ CLASSIFY_RESULT: "success", E2E_RESULT: "success" }, jobs);
    expect(status).toBe(1);
    expect(summary).toContain("E2E (Playwright / Chromium / authenticated-2)");
  });

  it("E2E jobが0件のときは終了コード1でsummaryに欠けた期待job名を書く", () => {
    const { status, summary } = run({ CLASSIFY_RESULT: "success", E2E_RESULT: "success" }, "");
    expect(status).toBe(1);
    expect(summary).toContain("E2E (Playwright / Chromium / public)");
    expect(summary).toContain("E2E (Playwright / Chromium / authenticated-1)");
    expect(summary).toContain("E2E (Playwright / Chromium / authenticated-2)");
  });

  it("失敗時は終了コード1でsummaryを書く", () => {
    const { status, summary } = run({ CLASSIFY_RESULT: "success", E2E_RESULT: "cancelled" });
    expect(status).toBe(1);
    expect(summary).toContain("cancelled");
  });
});

describe("E2E workflow gate contract", () => {
  const workflow = readFileSync(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.github/workflows/e2e.yml"),
    "utf8",
  );

  it("E2E gate jobはclassifyとe2eをneedsし、常に評価される", () => {
    expect(workflow).toContain("name: E2E gate");
    expect(workflow).toContain("needs: [classify, e2e]");
    expect(workflow).toContain("if: always()");
    expect(workflow).toContain("needs.classify.result");
    expect(workflow).toContain("needs.e2e.result");
  });

  it("jobs一覧を最新attemptで取得するため actions: read を付ける", () => {
    expect(workflow).toContain("actions: read");
    expect(workflow).toContain("filter=latest");
    expect(workflow).toContain("E2E_JOBS_FILE");
  });

  it("failure・cancelledのどちらでもartifactを保存し、globalTimeoutをmatrixから渡す", () => {
    expect(workflow).toContain("if: failure() || cancelled()");
    expect(workflow).toContain("E2E_GLOBAL_TIMEOUT_MS: ${{ matrix.global_timeout_ms }}");
  });

  it("期待するjob一覧がe2e.ymlのmatrix定義と一致する", () => {
    const parsed = parse(workflow);
    const matrixNames = parsed.jobs.e2e.strategy.matrix.include.map((entry) => entry.name);
    expect(matrixNames).toEqual(EXPECTED_E2E_JOB_NAMES);
  });
});
