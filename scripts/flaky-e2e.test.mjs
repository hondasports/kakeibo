// @vitest-environment node

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { summarizeE2EReport } from "./flaky-e2e.mjs";

describe("summarizeE2EReport", () => {
  it("extracts passed-on-retry specs from playwright JSON report", () => {
    const report = {
      suites: [
        {
          suites: [
            {
              specs: [
                {
                  file: "e2e/a.spec.ts",
                  title: "flaky one",
                  tests: [
                    { status: "flaky", results: [{ status: "failed" }, { status: "passed" }] },
                  ],
                },
                {
                  file: "e2e/b.spec.ts",
                  title: "clean pass",
                  tests: [{ status: "expected", results: [{ status: "passed" }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(summarizeE2EReport(report).flaky).toEqual([
      { file: "e2e/a.spec.ts", title: "flaky one" },
    ]);
  });
});

const reportScript = fileURLToPath(new URL("./report-flaky-e2e.mjs", import.meta.url));

function runReporter(tests, errors = []) {
  const cwd = mkdtempSync(join(tmpdir(), "e2e-summary-"));
  try {
    if (tests) {
      mkdirSync(join(cwd, "e2e-results"));
      writeFileSync(
        join(cwd, "e2e-results/results.json"),
        JSON.stringify({
          errors,
          suites: [{ specs: [{ file: "e2e/a.spec.ts", title: "例", tests }] }],
        }),
      );
    }
    const result = spawnSync(process.execPath, [reportScript], { cwd, encoding: "utf8" });
    expect(result.status).toBe(0);
    return result.stdout;
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

describe("E2Eの集計出力", () => {
  it("レポートが生成されていなければ識別できる", () => {
    expect(runReporter()).toContain("`e2e-results/results.json` なし");
  });
  it("スキップだけの結果を初回成功や最終失敗と区別する", () => {
    const summary = runReporter([
      { status: "skipped", expectedStatus: "skipped", results: [{ status: "skipped" }] },
    ]);
    expect(summary).toContain("初回成功 0 件 / 最終失敗 0 件 / スキップ 1 件 / 再試行成功 0 件");
    expect(summary).not.toContain("全テスト初回通過");
  });
  it("グローバルタイムアウトで中断・未実行になったケースと指定スキップを区別する", () => {
    const summary = runReporter(
      [
        { status: "skipped", expectedStatus: "passed", results: [{ status: "interrupted" }] },
        { status: "skipped", expectedStatus: "passed", results: [] },
        { status: "skipped", expectedStatus: "passed", results: [{ status: "skipped" }] },
        { status: "skipped", expectedStatus: "skipped", results: [{ status: "skipped" }] },
      ],
      [{ message: "Timed out waiting for the entire test run" }],
    );
    expect(summary).toContain("最終失敗 0 件 / スキップ 1 件");
    expect(summary).toContain("中断 1 件 / 未実行 2 件 / 実行全体のエラー 1 件");
  });

  it("初回成功・最終失敗・再試行成功を数え、再試行成功の場所を表示する", () => {
    const summary = runReporter([
      { status: "expected", results: [{ status: "passed" }] },
      { status: "expected", results: [{ status: "failed" }] },
      { status: "unexpected", results: [{ status: "failed" }, { status: "failed" }] },
      { status: "flaky", results: [{ status: "failed" }, { status: "passed" }] },
    ]);
    expect(summary).toContain("初回成功 1 件 / 最終失敗 1 件 / スキップ 0 件 / 再試行成功 1 件");
    expect(summary).toContain("| e2e/a.spec.ts | 例 |");
  });
});
