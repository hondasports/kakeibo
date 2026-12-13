import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_CATEGORY_OPTION_COUNT,
  DEFAULT_CATEGORY_OPTION_NAME_PATTERN,
} from "../../e2e/helpers/categoryOptions";
import { DEFAULT_CATEGORIES } from "../../lib/domain/categories/defaults";

const responsiveSource = readFileSync(join(process.cwd(), "e2e/responsive.spec.ts"), "utf8");

describe("R-6 のカテゴリ計測対象", () => {
  it("初期カテゴリと選択中の表示だけに一致する", () => {
    expect(DEFAULT_CATEGORY_OPTION_COUNT).toBe(DEFAULT_CATEGORIES.length);
    for (const category of DEFAULT_CATEGORIES) {
      expect(DEFAULT_CATEGORY_OPTION_NAME_PATTERN.test(category.name)).toBe(true);
      expect(DEFAULT_CATEGORY_OPTION_NAME_PATTERN.test(`${category.name} 選択中`)).toBe(true);
    }
  });

  it("初期カテゴリ名を含むE2Eカテゴリは対象外にする", () => {
    for (const name of [
      "E2Eカテゴリ-食費-Issue322",
      "E2Eカテゴリ-日用品-Issue322",
      "E2Eカテゴリ-食費-税レビュー",
      "E2Eカテゴリ-食費-税レビュー 選択中",
      "E2Eカテゴリ-混在税レビュー",
      "E2Eカテゴリ-食費-税summary",
      "E2Eカテゴリ-税配分",
    ]) {
      expect(DEFAULT_CATEGORY_OPTION_NAME_PATTERN.test(name)).toBe(false);
    }
  });

  it("responsive.spec.ts のR-6では初期カテゴリへ絞った選択肢だけを計測する", () => {
    expect(responsiveSource).toContain('from "./helpers/categoryOptions"');
    expect(responsiveSource).toContain(
      'getByRole("option", { name: DEFAULT_CATEGORY_OPTION_NAME_PATTERN })',
    );
    expect(responsiveSource).toContain("toHaveCount(DEFAULT_CATEGORY_OPTION_COUNT)");
  });
});
