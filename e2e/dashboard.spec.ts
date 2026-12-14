import { expect, test } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/auth";
import {
  cleanupE2eExpenseEntries,
  cleanupTestReceipts,
  resetTestWeekSession,
} from "./helpers/cleanup";
import { getCurrentWeekStartDate } from "./helpers/currentPeriod";
import { saveExpense } from "./helpers/expenseEntry";
import { expectNoHorizontalOverflow } from "./helpers/viewport";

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

  test("@smoke [Issue #1768] 週間天気の帯を主役にし、幅ごとに導線と表示を分ける", async ({
    page,
  }) => {
    const weekDayOptions = page.getByRole("listbox", { name: "週内の日付候補" });
    const savedDateOption = weekDayOptions.getByRole("option").first();
    await savedDateOption.click();
    const savedDateLabel = (await savedDateOption.locator("small").textContent())?.trim();
    if (!savedDateLabel) throw new Error("保存する日付のラベルを取得できませんでした");

    await saveExpense(page, "ダッシュボード導線確認", "1200");

    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
      { width: 320, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "今週のダッシュボード" })).toBeVisible();

      const band = page.getByRole("list", { name: "今週の記録" });
      await expect(band).toBeVisible();
      await expect(band.locator("li")).toHaveCount(7);
      const savedDateCell = band.locator("li").filter({ hasText: savedDateLabel });
      await expect(savedDateCell).toHaveCount(1);
      await expect(savedDateCell).toContainText("1件");
      if (viewport.width >= 900) {
        await expect(savedDateCell).toContainText("1,200円");
      } else {
        await expect(savedDateCell).not.toContainText("1,200円");
        await expectNoHorizontalOverflow(page);
      }

      const todayCell = band.locator('li[aria-current="date"]');
      await expect(todayCell).toHaveCount(1);
      await expect(todayCell).toContainText("今日");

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

      const bandBox = await band.boundingBox();
      const inputPanelBox = await inputPanel.boundingBox();
      const inputLinkBox = await inputLink.boundingBox();
      expect(bandBox).not.toBeNull();
      expect(inputPanelBox).not.toBeNull();
      expect(inputLinkBox).not.toBeNull();
      expect(bandBox!.y).toBeLessThan(inputPanelBox!.y);
      expect(inputLinkBox!.height).toBeGreaterThanOrEqual(44);

      for (let index = 0; index < 40; index += 1) {
        if (
          await inputLink.evaluate((element) => element.ownerDocument.activeElement === element)
        ) {
          break;
        }
        await page.keyboard.press("Tab");
      }
      await expect(inputLink).toBeFocused();
      const focusOutline = await inputLink.evaluate((element) => {
        const style = window.getComputedStyle(element);
        return { style: style.outlineStyle, width: style.outlineWidth };
      });
      expect(focusOutline.style).not.toBe("none");
      expect(focusOutline.width).not.toBe("0px");

      if (viewport.width < 900) {
        const summaryPanel = page.locator(".dashboard-summary-panel");
        await expect(summaryPanel.getByText("入力済み")).toBeVisible();
        await expect(summaryPanel.locator('[data-value="1件"]')).toHaveCount(1);
        await expect(inputPanel.locator('[data-value$="件入力済み"]')).toHaveCount(0); // e2e-copy-drift: allow
      }

      const weeklySummaryLink = page.getByRole("link", {
        exact: true,
        name: "今週のサマリーを見る",
      });
      await expect(weeklySummaryLink).toHaveCount(1);
      const weeklySummaryLinkBox = await weeklySummaryLink.boundingBox();
      expect(weeklySummaryLinkBox).not.toBeNull();
      expect(weeklySummaryLinkBox!.height).toBeGreaterThanOrEqual(44);
      await expect(
        page.getByRole("link", { exact: true, name: "今月の月次サマリーを見る" }),
      ).toHaveCount(1);
      await expect(
        page.getByRole("link", { exact: true, name: "今年の年次サマリーを見る" }),
      ).toHaveCount(1);
    }
  });
});
