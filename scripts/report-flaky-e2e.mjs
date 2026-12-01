/* #958: playwright JSON report (e2e-results/results.json) から
 * flaky(passed-on-retry)テストを抽出し、GitHub Step Summary向けの
 * Markdownをstdoutへ出す。レポート不在/破損時はその旨だけ出してexit 0
 * （summary出力は観測でありゲートではない）。
 */
import { existsSync, readFileSync } from "node:fs";
import { summarizeE2EReport } from "./flaky-e2e.mjs";

const REPORT = "e2e-results/results.json";

if (!existsSync(REPORT)) {
  console.log("### E2E flaky report\n\n`e2e-results/results.json` なし（E2E未実行または生成失敗）");
  process.exit(0);
}

let report;
try {
  report = JSON.parse(readFileSync(REPORT, "utf8"));
} catch (error) {
  console.log(`### E2E flaky report\n\nレポート解析失敗: ${error.message}`);
  process.exit(0);
}

const { firstPass, failed, skipped, interrupted, notRun, runErrors, expectedFailure, flaky } =
  summarizeE2EReport(report);
console.log(
  flaky.length
    ? `### E2E flaky report — ${flaky.length} 件のpassed-on-retry\n`
    : "### E2E flaky report\n",
);
const summary = `初回成功 ${firstPass} 件 / 最終失敗 ${failed} 件 / スキップ ${skipped} 件 / 再試行成功 ${flaky.length} 件`;
console.log(expectedFailure > 0 ? `${summary} / 期待どおりの失敗 ${expectedFailure} 件` : summary);
if (interrupted > 0 || notRun > 0 || runErrors > 0) {
  console.log(`中断 ${interrupted} 件 / 未実行 ${notRun} 件 / 実行全体のエラー ${runErrors} 件`);
}
if (!flaky.length) {
  console.log("\nflaky なし");
  process.exit(0);
}

console.log("\n| file | title |");
console.log("|---|---|");
for (const t of flaky) console.log(`| ${t.file} | ${t.title} |`);
console.log("\nflaky テストはfollow-up Issueを起票して追跡する（#958 AC7）。");
