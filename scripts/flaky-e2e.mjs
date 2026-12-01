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
  const walk = (suites = []) => {
    for (const suite of suites) {
      for (const spec of suite.specs ?? []) {
        for (const test of spec.tests ?? []) {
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
      }
      walk(suite.suites ?? []);
    }
  };
  walk(report?.suites ?? []);
  return summary;
}
