import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  collectSkippedTests,
  evaluateSkippedReport,
  renderSkippedSummary,
} from "./check-e2e-skipped.mjs";

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "check-e2e-skipped.mjs");

describe("collectSkippedTests / evaluateSkippedReport", () => {
  it("skippedを含まないreportは成功する（passed・flakyは許可）", () => {
    const report = {
      suites: [
        {
          title: "smoke.spec.ts",
          file: "smoke.spec.ts",
          suites: [
            {
              title: "authenticated smoke",
              file: "smoke.spec.ts",
              specs: [
                {
                  file: "smoke.spec.ts",
                  title: "@smoke ログイン後に表示される",
                  tests: [{ status: "expected", results: [{ status: "passed" }] }],
                },
                {
                  file: "smoke.spec.ts",
                  title: "@smoke 再試行で通る",
                  tests: [
                    { status: "flaky", results: [{ status: "failed" }, { status: "passed" }] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    expect(collectSkippedTests(report)).toEqual([]);
    const verdict = evaluateSkippedReport(report);
    expect(verdict.passed).toBe(true);
    expect(verdict.skipped).toEqual([]);
    expect(renderSkippedSummary(verdict)).toContain("- skipped: `0`");
  });

  it("skippedを含むreportは失敗し、skipされたテスト名とファイル名を出す", () => {
    const report = {
      suites: [
        {
          title: "system-admin-membership.spec.ts",
          file: "system-admin-membership.spec.ts",
          suites: [
            {
              title: "system admin membership operation",
              file: "system-admin-membership.spec.ts",
              specs: [
                {
                  file: "system-admin-membership.spec.ts",
                  title: "@smoke ユーザー詳細からA→B transferを確認し、activeGroupIdも補正する",
                  tests: [
                    {
                      status: "skipped",
                      expectedStatus: "skipped",
                      results: [{ status: "skipped" }],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          title: "notifications.spec.ts",
          file: "notifications.spec.ts",
          specs: [
            {
              file: "notifications.spec.ts",
              title: "@smoke 管理者が全体設定を変更し監査ログに記録される",
              tests: [
                {
                  status: "skipped",
                  expectedStatus: "passed",
                  results: [],
                },
              ],
            },
          ],
        },
      ],
    };

    const verdict = evaluateSkippedReport(report);
    expect(verdict.passed).toBe(false);
    expect(verdict.skipped).toEqual([
      {
        file: "system-admin-membership.spec.ts",
        title:
          "system admin membership operation › @smoke ユーザー詳細からA→B transferを確認し、activeGroupIdも補正する",
      },
      {
        file: "notifications.spec.ts",
        title: "@smoke 管理者が全体設定を変更し監査ログに記録される",
      },
    ]);

    const summary = renderSkippedSummary(verdict);
    expect(summary).toContain("- result: `fail`");
    expect(summary).toContain("- skipped: `2`");
    expect(summary).toContain("system-admin-membership.spec.ts");
    expect(summary).toContain("ユーザー詳細からA→B transferを確認し、activeGroupIdも補正する");
    expect(summary).toContain("管理者が全体設定を変更し監査ログに記録される");
  });

  it("reportが未取得または不正な形式なら失敗に倒す（fail closed）", () => {
    expect(evaluateSkippedReport(undefined).passed).toBe(false);
    expect(evaluateSkippedReport({}).passed).toBe(false);
  });

  it("テスト結果が1件も無いreportは失敗に倒し、テスト結果が無いことをreasonに出す（fail closed）", () => {
    const emptyReports = [
      { suites: [] },
      { suites: [{}] },
      {
        suites: [
          {
            title: "smoke.spec.ts",
            file: "smoke.spec.ts",
            specs: [{ file: "smoke.spec.ts", title: "@smoke empty", tests: [] }],
          },
        ],
      },
    ];

    for (const report of emptyReports) {
      const verdict = evaluateSkippedReport(report);
      expect(verdict.passed).toBe(false);
      expect(verdict.skipped).toBeNull();
      expect(verdict.reason).toContain("テスト結果が無い");
      const summary = renderSkippedSummary(verdict);
      expect(summary).toContain("- result: `fail`");
      expect(summary).toContain("テスト結果が無い");
      expect(summary).not.toContain("- skipped: `0`");
    }
  });
});

describe("check-e2e-skipped CLI", () => {
  const run = (reportContent) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "e2e-skipped-"));
    const summaryPath = path.join(dir, "summary.md");
    try {
      if (reportContent !== undefined) {
        mkdirSync(path.join(dir, "e2e-results"), { recursive: true });
        writeFileSync(path.join(dir, "e2e-results/results.json"), reportContent);
      }
      let status = 0;
      let stdout = "";
      try {
        stdout = execFileSync(process.execPath, [SCRIPT], {
          cwd: dir,
          env: {
            PATH: process.env.PATH,
            GITHUB_STEP_SUMMARY: summaryPath,
          },
          encoding: "utf8",
          stdio: "pipe",
        });
      } catch (error) {
        status = error.status;
        stdout = String(error.stdout ?? "");
      }
      let summary = "";
      try {
        summary = readFileSync(summaryPath, "utf8");
      } catch {
        // summaryが書かれない場合は空のまま
      }
      return { status, stdout, summary };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("skippedが0件なら終了コード0でsummaryに0件と書く", () => {
    const report = JSON.stringify({
      suites: [
        {
          file: "e2e/ok.spec.ts",
          title: "e2e/ok.spec.ts",
          specs: [
            {
              file: "e2e/ok.spec.ts",
              title: "@smoke ok",
              tests: [{ status: "expected", results: [{ status: "passed" }] }],
            },
          ],
        },
      ],
    });
    const { status, summary } = run(report);
    expect(status).toBe(0);
    expect(summary).toContain("- result: `pass`");
    expect(summary).toContain("- skipped: `0`");
  });

  it("skippedが1件以上なら終了コード1でテスト名を出力する", () => {
    const report = JSON.stringify({
      suites: [
        {
          file: "e2e/system-admin-search.spec.ts",
          title: "e2e/system-admin-search.spec.ts",
          specs: [
            {
              file: "e2e/system-admin-search.spec.ts",
              title: "@smoke 未入力のユーザー・グループ・管理者候補検索を実行できる",
              tests: [
                {
                  status: "skipped",
                  expectedStatus: "skipped",
                  results: [{ status: "skipped" }],
                },
              ],
            },
          ],
        },
      ],
    });
    const { status, stdout, summary } = run(report);
    expect(status).toBe(1);
    expect(stdout).toContain("@smoke 未入力のユーザー・グループ・管理者候補検索を実行できる");
    expect(summary).toContain("- result: `fail`");
    expect(summary).toContain("@smoke 未入力のユーザー・グループ・管理者候補検索を実行できる");
  });

  it("レポート不在または壊れたJSONは終了コード1", () => {
    expect(run(undefined).status).toBe(1);
    expect(run("{broken").status).toBe(1);
  });

  it("テスト結果が0件のレポートは終了コード1でsummaryに理由を書く", () => {
    for (const content of [JSON.stringify({ suites: [] }), JSON.stringify({ suites: [{}] })]) {
      const { status, summary } = run(content);
      expect(status).toBe(1);
      expect(summary).toContain("- result: `fail`");
      expect(summary).toContain("テスト結果が無い");
    }
  });
});
