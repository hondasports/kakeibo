import { describe, expect, it } from "vitest";
import {
  atRuleBlockBodies,
  declarationsOf,
  readCssSource,
  stripAtRuleBlocks,
} from "../../../test/cssSource";

const SMARTPHONE_QUERY = "@media not all and (min-width: 900px)";

function gridTemplateTracks(declarations: string) {
  const columns = declarations.match(/grid-template-columns:\s*([^;]+);/)?.[1].trim() ?? "";
  return columns.match(/minmax\([^)]*\)|\S+/g) ?? [];
}

describe("CategorySettingsRowSummary responsive styles", () => {
  const css = readCssSource("src/App.css");
  const smartphoneSummary = declarationsOf(
    atRuleBlockBodies(css, SMARTPHONE_QUERY).join("\n"),
    ".category-settings-summary",
  );
  const topLevelSummary = declarationsOf(stripAtRuleBlocks(css), ".category-settings-summary");

  it("SPでは色・名前と状態を1行目、並び替えと編集を2行目に置ける2列へ分ける", () => {
    const tracks = gridTemplateTracks(smartphoneSummary);

    expect(tracks).toHaveLength(2);
    expect(tracks[0]).toMatch(/^minmax\(\s*0(px)?\s*,/);
  });

  it("SP向けの2列指定をメディアクエリの外へ出さない", () => {
    expect(topLevelSummary).toMatch(/grid-template-columns/);
    expect(gridTemplateTracks(topLevelSummary)).not.toHaveLength(2);
  });

  it("PCでは名前・並び替え・編集の3列構成にする", () => {
    const tracks = gridTemplateTracks(topLevelSummary);

    expect(tracks).toHaveLength(3);
    expect(topLevelSummary).toContain("grid-template-columns: minmax(0, 1fr) auto auto");
  });

  it("SPでは先頭の名前を全幅にして1段目に置き、この指定をメディアクエリの外へ出さない", () => {
    const smartphoneFirstChild = declarationsOf(
      atRuleBlockBodies(css, SMARTPHONE_QUERY).join("\n"),
      ".category-settings-summary > :first-child",
    );
    const topLevelFirstChild = declarationsOf(
      stripAtRuleBlocks(css),
      ".category-settings-summary > :first-child",
    );

    expect(smartphoneFirstChild).toMatch(/grid-column:\s*1\s*\/\s*-1/);
    expect(topLevelFirstChild).not.toMatch(/grid-column/);
  });
});
