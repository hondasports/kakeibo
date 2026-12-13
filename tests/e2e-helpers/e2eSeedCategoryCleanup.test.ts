import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const E2E_DIR = join(process.cwd(), "e2e");
const DRAFT_SEED_CALL = /\bseed[A-Za-z0-9]*Draft[A-Za-z0-9]*ByUser\s*\(/;
const CATEGORY_CLEANUP_CALL = /cleanupTestCategories(?:ByUser)?\s*\(/;
const AFTER_EACH_CATEGORY_CLEANUP = new RegExp(
  String.raw`test\.afterEach\(\s*async\s*\([^)]*\)\s*=>\s*\{[\s\S]{0,600}?` +
    CATEGORY_CLEANUP_CALL.source,
);
const FINALLY_CATEGORY_CLEANUP = new RegExp(
  String.raw`finally\s*\{[\s\S]{0,600}?` + CATEGORY_CLEANUP_CALL.source,
);

const EXPECTED_DRAFT_SEED_SPEC_FILES = [
  "ai-expense-queue.basis-regression.spec.ts",
  "ai-expense-queue.spec.ts",
  "ai-expense-queue.tax-evidence.spec.ts",
  "ai-expense-queue.tax-regression.spec.ts",
  "ai-expense-queue.tax-summary-state.spec.ts",
  "ai-expense-tax-allocation.spec.ts",
];

const SCOPED_SEED_USERS: Array<{ file: string; describeTitle?: string }> = [
  { file: "ai-expense-queue.spec.ts", describeTitle: "下書き確認の税状態保存" },
  {
    file: "ai-expense-queue.spec.ts",
    describeTitle: "Issue #179 AI下書きからexpenseEntriesへ登録",
  },
  {
    file: "ai-expense-queue.spec.ts",
    describeTitle: "Issue #1123 AI下書き登録から週次サマリー",
  },
  { file: "ai-expense-queue.spec.ts", describeTitle: "Issue #670 混在レシートの商品単位修正" },
  { file: "ai-expense-queue.spec.ts", describeTitle: "Issue #435 税率別集計の conflict 修正" },
  { file: "ai-expense-queue.basis-regression.spec.ts" },
  {
    file: "ai-expense-queue.tax-summary-state.spec.ts",
    describeTitle: "Issue #1015 旧形式の税内訳",
  },
  { file: "ai-expense-queue.tax-evidence.spec.ts" },
  {
    file: "ai-expense-queue.tax-regression.spec.ts",
    describeTitle: "Issue #672 税判定回帰の代表E2E",
  },
  { file: "ai-expense-tax-allocation.spec.ts" },
];

function readSpec(file: string) {
  return readFileSync(join(E2E_DIR, file), "utf8");
}

function extractDescribeScope(source: string, describeTitle: string) {
  const marker = `test.describe("${describeTitle}"`;
  const start = source.indexOf(marker);
  if (start < 0) {
    throw new Error(`${describeTitle} が見つかりません`);
  }
  const next = source.indexOf("\ntest.describe(", start + marker.length);
  return source.slice(start, next === -1 ? undefined : next);
}

function hasCategoryPostCleanup(source: string) {
  return AFTER_EACH_CATEGORY_CLEANUP.test(source) || FINALLY_CATEGORY_CLEANUP.test(source);
}

describe("e2eSeedDraft 由来カテゴリの後始末", () => {
  it("下書きseedを直接使うspecの列挙が漏れていない", () => {
    const actual = readdirSync(E2E_DIR)
      .filter((file) => file.endsWith(".spec.ts"))
      .filter((file) => DRAFT_SEED_CALL.test(readSpec(file)))
      .sort();

    expect(actual).toEqual(EXPECTED_DRAFT_SEED_SPEC_FILES);
  });

  for (const scope of SCOPED_SEED_USERS) {
    const label = `${scope.file}${scope.describeTitle ? ` / ${scope.describeTitle}` : ""}`;
    it(`${label} は afterEach または finally でE2Eカテゴリを削除する`, () => {
      const source = readSpec(scope.file);
      const scopedSource = scope.describeTitle
        ? extractDescribeScope(source, scope.describeTitle)
        : source;

      expect(source).toMatch(DRAFT_SEED_CALL);
      expect(hasCategoryPostCleanup(scopedSource)).toBe(true);
    });
  }
});
