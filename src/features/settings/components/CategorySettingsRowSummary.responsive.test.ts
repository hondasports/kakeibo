import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SMARTPHONE_QUERY = "@media not all and (min-width: 900px) {";

function closingBraceIndex(source: string, from: number) {
  let depth = 1;
  for (let index = from; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  throw new Error("閉じ括弧が見つかりません");
}

function mediaBlockBodies(source: string, header: string) {
  const bodies: string[] = [];
  let cursor = 0;
  for (let start = source.indexOf(header); start !== -1; start = source.indexOf(header, cursor)) {
    const bodyStart = source.indexOf("{", start) + 1;
    const bodyEnd = closingBraceIndex(source, bodyStart);
    bodies.push(source.slice(bodyStart, bodyEnd));
    cursor = bodyEnd + 1;
  }
  return bodies;
}

function stripMediaBlocks(source: string) {
  let topLevel = "";
  let cursor = 0;
  for (
    let start = source.indexOf("@media");
    start !== -1;
    start = source.indexOf("@media", cursor)
  ) {
    topLevel += source.slice(cursor, start);
    cursor = closingBraceIndex(source, source.indexOf("{", start) + 1) + 1;
  }
  return topLevel + source.slice(cursor);
}

function cssRules(body: string) {
  return [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: match[1].trim(),
    declarations: match[2],
  }));
}

function gridTemplateTracks(declarations: string) {
  const columns = declarations.match(/grid-template-columns:\s*([^;]+);/)?.[1].trim() ?? "";
  return columns.match(/minmax\([^)]*\)|\S+/g) ?? [];
}

function selectorIncludes(selector: string, target: string) {
  return selector.split(",").some((part) => part.trim() === target);
}

describe("CategorySettingsRowSummary responsive styles", () => {
  const css = readFileSync(resolve(process.cwd(), "src/App.css"), "utf8");
  const smartphoneRules = cssRules(mediaBlockBodies(css, SMARTPHONE_QUERY).join("\n"));
  const topLevelRules = cssRules(stripMediaBlocks(css));
  const smartphoneSummaryRule = smartphoneRules.find((rule) =>
    selectorIncludes(rule.selector, ".category-settings-summary"),
  );
  const topLevelSummaryRule = topLevelRules.find((rule) =>
    selectorIncludes(rule.selector, ".category-settings-summary"),
  );

  it("SPでは色・名前と状態を1行目、並び替えと編集を2行目に置ける2列へ分ける", () => {
    expect(smartphoneSummaryRule).toBeDefined();
    const tracks = gridTemplateTracks(smartphoneSummaryRule?.declarations ?? "");

    expect(tracks).toHaveLength(2);
    expect(tracks[0]).toMatch(/^minmax\(\s*0(px)?\s*,/);
  });

  it("SP向けの2列指定をメディアクエリの外へ出さない", () => {
    expect(topLevelSummaryRule).toBeDefined();
    expect(gridTemplateTracks(topLevelSummaryRule?.declarations ?? "")).not.toHaveLength(2);
  });

  it("PCでは名前・状態・並び替え・編集の4列構成にする", () => {
    const tracks = gridTemplateTracks(topLevelSummaryRule?.declarations ?? "");

    expect(tracks).toHaveLength(4);
    expect(topLevelSummaryRule?.declarations).toContain(
      "grid-template-columns: minmax(0, 1fr) auto auto auto",
    );
  });
});
