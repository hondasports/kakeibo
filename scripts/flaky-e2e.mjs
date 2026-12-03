function summarizeTestResult(summary, spec, test) {
  switch (test.status) {
    case "expected":
      if (test.results?.[0]?.status === "passed") summary.firstPass++;
      else summary.expectedFailure++;
      break;
    case "unexpected":
      summary.failed++;
      break;
    case "skipped":
      if (test.results?.some((result) => result.status === "interrupted")) {
        summary.interrupted++;
      } else if (test.expectedStatus === "skipped") {
        summary.skipped++;
      } else {
        summary.notRun++;
      }
      break;
    case "flaky":
      summary.flaky.push({
        file: spec.file ?? test.location?.file ?? "",
        title: spec.title ?? "",
      });
      break;
  }
}

function summarizeSuite(summary, suite) {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      summarizeTestResult(summary, spec, test);
    }
  }
  for (const childSuite of suite.suites ?? []) {
    summarizeSuite(summary, childSuite);
  }
}

/** Playwright JSONレポートからプロジェクト別のケース結果を集計する。 */
export function summarizeE2EReport(report) {
  const summary = {
    firstPass: 0,
    failed: 0,
    skipped: 0,
    interrupted: 0,
    notRun: 0,
    runErrors: (report?.errors ?? []).length,
    expectedFailure: 0,
    flaky: [],
  };
  for (const suite of report?.suites ?? []) {
    summarizeSuite(summary, suite);
  }
  return summary;
}
