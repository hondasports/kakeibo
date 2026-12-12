import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_REPORT_PATH = "e2e-results/results.json";

function collectFromSuite(suite, parentTitles, state) {
  if (!suite || typeof suite !== "object") return;
  const isFileRoot = Boolean(suite.title && suite.file && suite.title === suite.file);
  const suiteTitles = suite.title && !isFileRoot ? [...parentTitles, suite.title] : parentTitles;

  for (const spec of Array.isArray(suite.specs) ? suite.specs : []) {
    if (!spec || typeof spec !== "object") continue;
    for (const test of Array.isArray(spec.tests) ? spec.tests : []) {
      if (!test || typeof test !== "object") continue;
      state.total += 1;
      if (test.status !== "skipped") continue;
      const file = spec.file ?? suite.file ?? test.location?.file ?? "";
      const title = [...suiteTitles, spec.title].filter(Boolean).join(" › ");
      state.skipped.push({ file, title });
    }
  }
  for (const childSuite of Array.isArray(suite.suites) ? suite.suites : []) {
    collectFromSuite(childSuite, suiteTitles, state);
  }
}

function collectReportTests(report) {
  const state = { total: 0, skipped: [] };
  for (const suite of Array.isArray(report?.suites) ? report.suites : []) {
    collectFromSuite(suite, [], state);
  }
  return state;
}

/** Playwright JSON report から status === "skipped" のテストを抽出する。 */
export function collectSkippedTests(report) {
  return collectReportTests(report).skipped;
}

/**
 * Playwright JSON report を検査し、skipped が1件以上、またはレポート未取得・破損・テスト結果0件なら失敗に倒す。
 */
export function evaluateSkippedReport(report, reportPath = DEFAULT_REPORT_PATH) {
  if (!report || typeof report !== "object" || !Array.isArray(report.suites)) {
    return {
      passed: false,
      skipped: null,
      reason: `E2E レポート（${reportPath}）を読み込めないため、skip 件数を確認できません`,
    };
  }
  const { total, skipped } = collectReportTests(report);
  if (total === 0) {
    return {
      passed: false,
      skipped: null,
      reason: `E2E レポート（${reportPath}）にテスト結果が無いため、skip 件数を確認できません`,
    };
  }
  if (skipped.length > 0) {
    return {
      passed: false,
      skipped,
      reason: `skip された E2E テストが ${skipped.length} 件あります`,
    };
  }
  return {
    passed: true,
    skipped,
    reason: "skip された E2E テストはありません",
  };
}

export function readE2EReport(filePath = DEFAULT_REPORT_PATH) {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return undefined;
  }
}

export function renderSkippedSummary({ passed, skipped, reason }) {
  const lines = ["### E2E skipped check", `- result: \`${passed ? "pass" : "fail"}\``];
  if (Array.isArray(skipped)) {
    lines.push(`- skipped: \`${skipped.length}\``);
    for (const test of skipped) {
      const label = test.file ? `\`${test.file}\`: ${test.title}` : test.title;
      lines.push(`  - ${label}`);
    }
  }
  lines.push(`- reason: ${reason}`, "");
  return lines.join("\n");
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === path.resolve(fileURLToPath(import.meta.url))) {
  const reportPath = process.env.E2E_REPORT_FILE || DEFAULT_REPORT_PATH;
  const verdict = evaluateSkippedReport(readE2EReport(reportPath), reportPath);
  const summary = renderSkippedSummary(verdict);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(summary);
  process.exitCode = verdict.passed ? 0 : 1;
}
