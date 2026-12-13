import { expect, test } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/auth";
import {
  cleanupE2eExpenseEntries,
  cleanupTestReceipts,
  resetTestWeekSession,
} from "./helpers/cleanup";
import { getCurrentWeekStartDate } from "./helpers/currentPeriod";
import { saveExpense } from "./helpers/expenseEntry";

test.describe("ダッシュボード", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAuthenticated(page, "/weeks/current/input");
    await cleanupE2eExpenseEntries({ page });
    await cleanupTestReceipts({ page });
    await resetTestWeekSession(getCurrentWeekStartDate(), { page });
  });

  test.afterEach(async ({ page }) => {
    await cleanupE2eExpenseEntries({ page });
    await cleanupTestReceipts({ page });
    await resetTestWeekSession(getCurrentWeekStartDate(), { page });
  });

  test("@smoke [Issue #1731/#1739] 未完了週の入力導線とサマリー導線は幅ごとに重複しない", async ({
    page,
  }) => {
    await saveExpense(page, "ダッシュボード導線確認", "1200");

    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
      { width: 320, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "今週のダッシュボード" })).toBeVisible();

      const inputPanel = page.locator(".dashboard-input-panel");
      await expect(inputPanel).toBeVisible();
      const inputLink = inputPanel.getByRole("link", { name: "支出・収入を入力する" });
      await expect(inputLink).toHaveCount(1);
      await expect(inputLink).toHaveAttribute("href", "/weeks/current/input");
      await expect(inputPanel.getByRole("link", { name: "入力を再開" })).toHaveCount(0); // e2e-copy-drift: allow
      await expect(inputPanel.getByRole("link", { name: "新しく入力する" })).toHaveCount(0); // e2e-copy-drift: allow
      await expect(
        inputPanel.getByText("これまでの記録を残したまま、今週にさらに記録を追加します"), // e2e-copy-drift: allow
      ).toHaveCount(0);

      if (viewport.width >= 900) {
        await expect(page.getByRole("link", { name: /^今月の月次サマリーを見る/ })).toHaveCount(1);
        await expect(page.getByRole("link", { name: /^今月の月次サマリーを見る$/ })).toHaveCount(0);
        await expect(page.getByRole("link", { name: /^今月の月次サマリーを見る ›$/ })).toHaveCount(
          1,
        );
      } else {
        const summaryPanel = page.locator(".dashboard-summary-panel");
        await expect(summaryPanel.getByText("入力済み")).toBeVisible();
        await expect(summaryPanel.locator('[data-value="1件"]')).toHaveCount(1);
        await expect(inputPanel.locator('[data-value$="件入力済み"]')).toHaveCount(0);
      }

      await expect(page.getByRole("link", { name: /^今週のサマリーを見る/ }).first()).toBeVisible();
      await expect(
        page.getByRole("link", { name: /^今月の月次サマリーを見る/ }).first(),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: /^今年の年次サマリーを見る/ }).first(),
      ).toBeVisible();
    }
  });
});
