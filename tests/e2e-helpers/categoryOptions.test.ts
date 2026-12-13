import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORY_OPTIONS } from "../../e2e/helpers/categoryOptions";
import { DEFAULT_CATEGORIES } from "../../lib/domain/categories/defaults";

const responsiveSource = readFileSync(join(process.cwd(), "e2e/responsive.spec.ts"), "utf8");

describe("R-6 のカテゴリ計測対象", () => {
  it("初期カテゴリごとに完全一致の選択肢パターンを持つ", () => {
    expect(DEFAULT_CATEGORY_OPTIONS.map((category) => category.name)).toEqual(
      DEFAULT_CATEGORIES.map((category) => category.name),
    );
    for (const [index, category] of DEFAULT_CATEGORIES.entries()) {
      const option = DEFAULT_CATEGORY_OPTIONS[index];
      expect(option.namePattern.test(category.name)).toBe(true);
      expect(option.namePattern.test(`${category.name} 選択中`)).toBe(true);
    }
  });

  it("初期カテゴリ名を含むE2Eカテゴリはどの選択肢パターンでも対象外にする", () => {
    for (const name of [
      "E2Eカテゴリ-食費-Issue322",
      "E2Eカテゴリ-日用品-Issue322",
      "E2Eカテゴリ-食費-税レビュー",
      "E2Eカテゴリ-食費-税レビュー 選択中",
      "E2Eカテゴリ-混在税レビュー",
      "E2Eカテゴリ-食費-税summary",
      "E2Eカテゴリ-税配分",
    ]) {
      expect(DEFAULT_CATEGORY_OPTIONS.some((category) => category.namePattern.test(name))).toBe(
        false,
      );
    }
  });

  it("responsive.spec.ts のR-6では初期カテゴリごとに1件だけを計測する", () => {
    expect(responsiveSource).toContain('from "./helpers/categoryOptions"');
    expect(responsiveSource).toContain(`for (const category of DEFAULT_CATEGORY_OPTIONS) {
        const categoryOption = categoryList.getByRole("option", { name: category.namePattern });
        await expect(categoryOption).toHaveCount(1);
        await expect(categoryOption).toBeVisible();
        await expectNoContentOverflow(categoryOption);
      }`);
    expect(responsiveSource).not.toContain("DEFAULT_CATEGORY_OPTION_COUNT");
  });
});
