import { test, expect } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/auth";
import { cleanupE2eExpenseEntries, cleanupSavedExpenseSearches } from "./helpers/cleanup";
import { saveExpense } from "./helpers/expenseEntry";
import {
  expectNoContentOverflow,
  expectNoHorizontalOverflow,
  expectNoOverlapWithin,
} from "./helpers/viewport";

test.describe("履歴検索（Issue #537 / #637〜#643）", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAuthenticated(page, "/weeks/current/input");
    await cleanupE2eExpenseEntries({ page });
    await cleanupSavedExpenseSearches({ page });
  });

  test.afterEach(async ({ page }) => {
    await cleanupE2eExpenseEntries({ page });
    await cleanupSavedExpenseSearches({ page });
  });

  test("@smoke ヘッダー検索から店名で支出を見つけられる", async ({ page }) => {
    await saveExpense(page, "検索用スーパー北浜", "3210", { clearTimeout: 15_000 });

    await page.getByLabel("履歴を検索").fill("北浜");
    await page.getByRole("button", { name: "検索する" }).click();

    await expect(page).toHaveURL(/\/search\?q=/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "履歴検索", level: 1 })).toBeVisible();
    await expect(page.getByText("検索用スーパー北浜").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("3,210円").first()).toBeVisible();

    // Issue #1295: 狭いPC幅（900〜1199px）で年つき日付の一覧が枠からはみ出さないこと
    // Issue #1602: 操作ボタンが操作列からはみ出して金額に重ならないこと
    const expenseList = page.getByRole("table", { name: "支出の検索結果" });
    const resultRow = expenseList
      .getByTestId("receipt-row")
      .filter({ hasText: "検索用スーパー北浜" })
      .first();
    await expect(resultRow.locator(".receipt-row-date").first()).toHaveCSS(
      "font-variant-numeric",
      "tabular-nums",
    );
    await expect(resultRow.locator(".receipt-row-amount").first()).toHaveCSS(
      "font-variant-numeric",
      "tabular-nums",
    );
    for (const width of [320, 390, 900, 1199, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(expenseList).toBeVisible();
      await expectNoHorizontalOverflow(page);
      if (width >= 900) {
        await expectNoContentOverflow(expenseList);
        await expectNoOverlapWithin(resultRow, ".receipt-row-amount", ".receipt-row-actions > *");
      }
    }

    // 「この週を見る」は日付のリンクに移した（Issue #1602）
    await expect(resultRow.getByText("この週を見る")).toHaveCount(0); // e2e-copy-drift: allow
    await resultRow
      .getByRole("link", { name: /検索用スーパー北浜.*が属する週のサマリーを見る/ })
      .click();
    await expect(page).toHaveURL(/\/weeks\/\d{4}-\d{2}-\d{2}$/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();
  });

  test("@smoke 収入も履歴検索の結果と種別フィルタに含まれる", async ({ page }) => {
    await page.getByRole("tab", { name: "収入" }).click();
    await page.getByLabel("金額").fill("50000");
    await page.getByLabel("収入の内容・メモ").fill("検索用給与");
    await page.getByRole("button", { name: "保存する" }).click();
    await expect(page.getByText("収入を保存しました")).toBeVisible({ timeout: 15_000 });

    await page.getByLabel("履歴を検索").fill("検索用給与");
    await page.getByRole("button", { name: "検索する" }).click();
    await expect(page.getByRole("heading", { name: "履歴検索", level: 1 })).toBeVisible();
    await expect(page.getByText("収入一覧（1件）")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("検索用給与").first()).toBeVisible();

    // Issue #1295: 狭いPC幅（900〜1199px）で年つき日付の収入一覧が枠からはみ出さないこと
    const incomeList = page.getByRole("table", { name: "収入の検索結果" });
    for (const width of [900, 1199]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(incomeList).toBeVisible();
      await expectNoContentOverflow(incomeList);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    await page
      .getByRole("group", { name: "記録種別" })
      .getByRole("button", { name: "支出" })
      .click();
    await page.getByRole("button", { name: "絞り込む" }).click();
    await expect(page.getByText("条件に合う履歴はありません")).toBeVisible({ timeout: 15_000 });
  });

  test("@smoke 検索条件と適用中の条件をキーボードで操作できフォーカス輪郭が見える", async ({
    page,
  }) => {
    await saveExpense(page, "キーボード検索用商店", "1230", { clearTimeout: 15_000 });

    await page.goto("/search");
    const keywordInput = page.getByLabel("キーワード");
    await keywordInput.fill("キーボード検索用");
    await keywordInput.press("Enter");
    await expect(page).toHaveURL(/\/search\?q=/, { timeout: 10_000 });
    await expect(page.getByText("キーボード検索用商店").first()).toBeVisible({ timeout: 15_000 });

    const clearButton = page.getByRole("button", { name: "すべてクリア" });
    await expect(clearButton).toBeVisible();
    await clearButton.evaluate((element) => element.focus());
    await page.keyboard.press("Shift+Tab");
    const submitButton = page.getByRole("button", { name: "絞り込む", exact: true });
    await expect(submitButton).toBeFocused();
    await expect
      .poll(() =>
        submitButton.evaluate((element) =>
          Number.parseFloat(getComputedStyle(element).outlineWidth),
        ),
      )
      .toBeGreaterThan(0);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/search\?q=/, { timeout: 10_000 });

    const appliedChip = page
      .locator(".MuiChip-root")
      .filter({ hasText: "キーワード: キーボード検索用" })
      .first();
    await expect(appliedChip).toBeVisible();
    await appliedChip.evaluate((element) => element.focus());
    await page.keyboard.press("Delete");
    await expect(appliedChip).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.has("q")).toBe(false);
  });

  test("@smoke 検索条件が最近の検索に残り、保存してリロード後も1タップで再適用できる", async ({
    page,
  }) => {
    const savedName = "E2E保存検索";
    await saveExpense(page, "保存検索用スーパー東町", "4321", { clearTimeout: 15_000 });

    await page.goto("/search");
    await page.getByLabel("キーワード").fill("保存検索用");
    await page.getByRole("button", { name: "絞り込む", exact: true }).click();
    await expect(page).toHaveURL(/\/search\?q=/, { timeout: 10_000 });
    await expect(page.getByText("保存検索用スーパー東町").first()).toBeVisible({ timeout: 15_000 });

    // 検索ボタンで適用した条件が、要約として最近の検索に残る
    const recentList = page.getByRole("list", { name: "最近の検索" });
    await expect(recentList).toContainText("キーワード: 保存検索用", { timeout: 10_000 });

    try {
      await page.getByRole("button", { name: "この条件を保存" }).click();
      const dialog = page.getByRole("dialog", { name: "検索条件を保存" });
      await dialog.getByLabel("名前").fill(savedName);
      await dialog.getByRole("button", { name: "保存する" }).click();
      const savedList = page.getByRole("list", { name: "保存した検索" });
      await expect(savedList).toContainText(savedName, { timeout: 10_000 });

      // リロードして条件を外し、保存した検索から再適用すると同じ条件の結果に戻る
      await page.goto("/search");
      await expect(page.getByLabel("キーワード")).toHaveValue("");
      await page
        .getByRole("list", { name: "保存した検索" })
        .getByRole("button", { name: new RegExp(`^${savedName}(?!を)`) })
        .click();
      await expect(page).toHaveURL(/\/search\?q=/, { timeout: 10_000 });
      await expect(page.getByLabel("キーワード")).toHaveValue("保存検索用");
      await expect(page.getByText("保存検索用スーパー東町").first()).toBeVisible({
        timeout: 15_000,
      });
    } finally {
      // 保存した検索・最近の検索は他specに残さない（保存に失敗していても安全）
      await cleanupSavedExpenseSearches({ page });
    }
  });
});
