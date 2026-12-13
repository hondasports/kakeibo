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

  test("@smoke [Issue #1731] 未完了週の入力導線はPC・SP幅で1つだけ", async ({ page }) => {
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
      await expect(inputPanel.getByRole("link", { name: "入力を再開" })).toHaveCount(0);
      await expect(inputPanel.getByRole("link", { name: "新しく入力する" })).toHaveCount(0);
      await expect(
        inputPanel.getByText("これまでの記録を残したまま、今週にさらに記録を追加します"),
      ).toHaveCount(0);
    }
  });
});
