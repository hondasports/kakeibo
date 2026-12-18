import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const E2E_DIR = join(process.cwd(), "e2e");
const DRAFT_SEED_CALL = /\bseed[A-Za-z0-9]*Draft[A-Za-z0-9]*ByUser\s*\(/;
const CATEGORY_CLEANUP_CALL = /cleanupTestCategories(?:ByUser)?\s*\(/;
const AFTER_EACH_START = /\btest\.afterEach\s*\(\s*async\b\s*/g;
const FINALLY_START = /\bfinally\s*\{/g;

const EXPECTED_DRAFT_SEED_SPEC_FILES = [
  "ai-expense-queue.basis-regression.spec.ts",
  "ai-expense-queue.spec.ts",
  "ai-expense-queue.tax-evidence.spec.ts",
  "ai-expense-queue.tax-regression.spec.ts",
  "ai-expense-queue.tax-summary-state.spec.ts",
  "ai-expense-tax-allocation.spec.ts",
  "responsive.spec.ts",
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
  { file: "responsive.spec.ts", describeTitle: "入力画面PC2列のレシート入力列（Issue #1873）" },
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

function skipWhitespace(source: string, startIndex: number) {
  let index = startIndex;
  while (index < source.length && /\s/.test(source[index])) {
    index += 1;
  }
  return index;
}

function findBalancedEnd(source: string, openIndex: number, open: string, close: string) {
  let depth = 0;
  for (let index = openIndex; index < source.length; index += 1) {
    if (source[index] === open) {
      depth += 1;
    } else if (source[index] === close) {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

function extractBraceBody(source: string, openBraceIndex: number) {
  const closeBraceIndex = findBalancedEnd(source, openBraceIndex, "{", "}");
  if (closeBraceIndex < 0) {
    return null;
  }
  return source.slice(openBraceIndex + 1, closeBraceIndex);
}

function readArrowParameterListEnd(source: string, startIndex: number) {
  const index = skipWhitespace(source, startIndex);
  if (source[index] === "(") {
    const closeIndex = findBalancedEnd(source, index, "(", ")");
    return closeIndex < 0 ? -1 : closeIndex + 1;
  }
  const identifier = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(source.slice(index));
  return identifier ? index + identifier[0].length : -1;
}

function extractAfterEachCallbackBodies(source: string) {
  const bodies: string[] = [];
  for (const match of source.matchAll(AFTER_EACH_START)) {
    if (match.index === undefined) {
      continue;
    }
    const parameterListEnd = readArrowParameterListEnd(source, match.index + match[0].length);
    if (parameterListEnd < 0) {
      continue;
    }
    const arrowIndex = skipWhitespace(source, parameterListEnd);
    if (!source.startsWith("=>", arrowIndex)) {
      continue;
    }
    const bodyStart = skipWhitespace(source, arrowIndex + 2);
    if (source[bodyStart] !== "{") {
      continue;
    }
    const body = extractBraceBody(source, bodyStart);
    if (body !== null) {
      bodies.push(body);
    }
  }
  return bodies;
}

function extractFinallyBodies(source: string) {
  const bodies: string[] = [];
  for (const match of source.matchAll(FINALLY_START)) {
    if (match.index === undefined) {
      continue;
    }
    const openBraceIndex = match.index + match[0].length - 1;
    const body = extractBraceBody(source, openBraceIndex);
    if (body !== null) {
      bodies.push(body);
    }
  }
  return bodies;
}

function hasCategoryPostCleanup(source: string) {
  return [...extractAfterEachCallbackBodies(source), ...extractFinallyBodies(source)].some((body) =>
    CATEGORY_CLEANUP_CALL.test(body),
  );
}

describe("e2eSeedDraft 由来カテゴリの後始末", () => {
  it("finallyブロックの外にあるcleanupは後始末とみなさない", () => {
    const source = `
      async function example() {
        try {
          await seedTaxReviewDraftByUser(userId);
        } finally {
        }
        await cleanupTestCategories();
      }
    `;

    expect(hasCategoryPostCleanup(source)).toBe(false);
  });

  it("afterEachコールバックの外にあるcleanupは後始末とみなさない", () => {
    const source = `
      test.afterEach(async () => {
      });
      await cleanupTestCategories();
    `;

    expect(hasCategoryPostCleanup(source)).toBe(false);
  });

  it("finally本体にnested blockがあっても本体内のcleanupを検出する", () => {
    const source = `
      try {
        await seedTaxReviewDraftByUser(userId);
      } finally {
        await cleanupAiExpenseQueue();
        if (shouldCleanup) {
          await cleanupTestCategories();
        }
      }
    `;

    expect(hasCategoryPostCleanup(source)).toBe(true);
  });

  it("afterEach本体にnested blockがあっても本体内のcleanupを検出する", () => {
    const source = `
      test.afterEach(async ({ page }) => {
        await cleanupAiExpenseQueue();
        if (shouldCleanup) {
          await cleanupTestCategories();
        }
      });
    `;

    expect(hasCategoryPostCleanup(source)).toBe(true);
  });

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
