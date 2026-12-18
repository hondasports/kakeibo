import { describe, expect, it } from "vitest";
import {
  atRuleBlockBodies,
  declarationsOf,
  readCssSource,
  stripAtRuleBlocks,
} from "../../../test/cssSource";

describe("ai-expense-queue responsive styles", () => {
  const css = readCssSource("src/App.css");
  const topLevelCss = stripAtRuleBlocks(css);

  it("キューコンテナが横方向に内容を切り落とさない", () => {
    // 切り落としはメディアクエリ・コンテナクエリの中でも禁じる
    expect(declarationsOf(css, ".ai-expense-queue")).not.toMatch(/overflow:\s*hidden/);
    expect(declarationsOf(topLevelCss, ".ai-expense-queue")).toMatch(/max-width:\s*100%/);
  });

  it("ステータスサマリーが折り返せる", () => {
    expect(declarationsOf(topLevelCss, ".ai-expense-queue-status-summary")).toMatch(
      /flex-wrap:\s*wrap/,
    );
  });

  it("長いファイル名が折り返せる", () => {
    expect(declarationsOf(topLevelCss, ".ai-expense-queue-item-secondary")).toMatch(
      /overflow-wrap:\s*anywhere/,
    );
  });

  it("SP用のブロックでキューコンテナを切り落とすCSSでは検査が失敗する", () => {
    const broken = css.replace(
      "@media not all and (min-width: 900px) {",
      "@media not all and (min-width: 900px) {\n  .ai-expense-queue {\n    overflow: hidden;\n  }\n",
    );
    expect(broken).not.toBe(css);
    expect(declarationsOf(broken, ".ai-expense-queue")).toMatch(/overflow:\s*hidden/);
  });

  it("キューコンテナの max-width を消したCSSでは検査が失敗する（子のChipの max-width を数えない）", () => {
    const broken = topLevelCss.replace(/(\.ai-expense-queue\s*\{[^}]*?)max-width:\s*100%;/, "$1");
    expect(broken).not.toBe(topLevelCss);
    expect(broken).toMatch(
      /\.ai-expense-queue-status-summary \.MuiChip-root\s*\{[^}]*max-width:\s*100%/,
    );
    expect(declarationsOf(broken, ".ai-expense-queue")).not.toMatch(/max-width:\s*100%/);
  });

  it("入力ワークベンチは display: contents に依存しない", () => {
    expect(css).not.toMatch(/\.input-workbench[\s\S]*display:\s*contents/);
    expect(css).not.toMatch(
      /@media not all and \(min-width: 900px\)[\s\S]*\.input-workbench-queue[\s\S]*display:\s*contents/,
    );
  });

  it("SPとfallbackの1カラムではヘッダー→アクティブ→フォーム→登録済みの順に並べる", () => {
    expect(css).toMatch(/\.input-workbench\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(css).toMatch(
      /\.input-workbench\s*\{[^}]*grid-template-areas:\s*[^;]*"queue-header"[^;]*"queue-active"[^;]*"form"[^;]*"queue-registered"/,
    );
    expect(css).toMatch(/\.input-workbench-form\s*\{[^}]*grid-area:\s*form/);
    expect(css).toMatch(/\.input-workbench-queue-header\s*\{[^}]*grid-area:\s*queue-header/);
    expect(css).toMatch(/\.input-workbench-queue-active\s*\{[^}]*grid-area:\s*queue-active/);
    expect(css).toMatch(
      /\.input-workbench-queue-registered\s*\{[^}]*grid-area:\s*queue-registered/,
    );
  });

  it("PCで狭いコンテナの1カラムではフォームを先頭に配置する", () => {
    expect(css).toMatch(
      /@media \(min-width: 900px\)\s*\{\s*\.input-workbench--expense\s*\{[^}]*grid-template-areas:\s*[^;]*"form"[^;]*"queue-header"[^;]*"queue-active"[^;]*"queue-registered"/,
    );
  });

  it("824px以上のコンテナでは2カラム grid-template-areas でフォームとキュー3ブロックを配置する", () => {
    expect(css).toMatch(
      /@media \(min-width: 900px\)\s*\{\s*\.input-workbench--expense[\s\S]*@container input-workbench \(min-width: 824px\)/,
    );
    expect(css).toMatch(
      /@container input-workbench \(min-width: 824px\)\s*\{\s*\.input-workbench--expense\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) minmax\(340px, 1fr\)/,
    );
    expect(css).toMatch(
      /@container input-workbench \(min-width: 824px\)\s*\{\s*\.input-workbench--expense\s*\{[^}]*grid-template-areas:\s*[^;]*"form queue-header"[^;]*"form queue-active"[^;]*"form queue-registered"/,
    );
  });

  it("登録済みブロックがないときはSPのgrid-template-areasから登録済み行を外す", () => {
    expect(css).toMatch(
      /\.input-workbench--expense:not\(:has\(\.input-workbench-queue-registered\)\)\s*\{\s*grid-template-areas:\s*"queue-header"\s*"queue-active"\s*"form";/,
    );
  });

  it("登録済みブロックがないときは狭いPCの1カラムから登録済み行を外す", () => {
    expect(css).toMatch(
      /@media \(min-width: 900px\)\s*\{[\s\S]*?\.input-workbench--expense:not\(:has\(\.input-workbench-queue-registered\)\)\s*\{\s*grid-template-areas:\s*"form"\s*"queue-header"\s*"queue-active";/,
    );
  });

  it("登録済みブロックがないときは2カラムのgrid-template-areasから登録済み行を外す", () => {
    const twoColumnCss = atRuleBlockBodies(
      css,
      "@container input-workbench (min-width: 824px)",
    ).join("\n");
    expect(
      declarationsOf(
        twoColumnCss,
        ".input-workbench--expense:not(:has(.input-workbench-queue-registered))",
      ),
    ).toMatch(/grid-template-areas:\s*"form queue-header"\s*"form queue-active";/);
  });

  it("入力ワークベンチのコンテナがinline-size containmentを持つ", () => {
    expect(css).toMatch(/\.input-workbench-container\s*\{[^}]*container-type:\s*inline-size/);
    expect(css).toMatch(/\.input-workbench-container\s*\{[^}]*container-name:\s*input-workbench/);
  });
});
