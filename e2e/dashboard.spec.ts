import { expect, test } from "@playwright/test";
import {
  expectMinTapTarget,
  expectVisibleFocusOutline,
  tabUntilFocused,
} from "./helpers/accessibility";
import { gotoAuthenticated } from "./helpers/auth";
import { cleanupE2eExpenseEntries, resetTestWeekSession } from "./helpers/cleanup";
import { addWeeks, getCurrentWeekStartDate } from "./helpers/currentPeriod";
import { saveExpense } from "./helpers/expenseEntry";
import { expectNoHorizontalOverflow } from "./helpers/viewport";
import { addDays } from "../lib/domain/common/date";

function formatMonthDayLabel(isoDate: string): string {
  const [, month, day] = isoDate.split("-").map(Number);
  return `${month}/${day}`;
}

test.describe("ダッシュボード", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAuthenticated(page, "/weeks/current/input");
    await cleanupE2eExpenseEntries({ page });
    await resetTestWeekSession(getCurrentWeekStartDate(), { page });
  });

  test.afterEach(async ({ page }) => {
    await cleanupE2eExpenseEntries({ page });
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

      const todayCell = band.locator('li:has(button[aria-current="date"])');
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
      expect(bandBox).not.toBeNull();
      expect(inputPanelBox).not.toBeNull();
      expect(bandBox!.y).toBeLessThan(inputPanelBox!.y);
      await expectMinTapTarget(inputLink);

      if (viewport.width === 1280) {
        const firstInputDayButton = band.getByRole("button", { name: /に記録する$/ }).first();
        await expect(firstInputDayButton).toBeVisible();
        await tabUntilFocused(page, firstInputDayButton, {
          label: "firstInputDayButton",
          maxPresses: 40,
        });
        await expect(firstInputDayButton).toBeFocused();
        await expectVisibleFocusOutline(firstInputDayButton);
      }

      await tabUntilFocused(page, inputLink, { label: "inputLink", maxPresses: 40 });
      await expect(inputLink).toBeFocused();
      await expectVisibleFocusOutline(inputLink);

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
      await expectMinTapTarget(weeklySummaryLink);
      await expect(
        page.getByRole("link", { exact: true, name: "今月の月次サマリーを見る" }),
      ).toHaveCount(1);
      await expect(
        page.getByRole("link", { exact: true, name: "今年の年次サマリーを見る" }),
      ).toHaveCount(1);
    }
  });

  test("@smoke [Issue #1887] ダッシュボードの帯から選んだ過去日で入力を始める", async ({
    page,
  }) => {
    const currentWeekStartDate = getCurrentWeekStartDate();
    const previousWeekStartDate = addWeeks(currentWeekStartDate, -1);
    const targetDate = addDays(previousWeekStartDate, 6);
    const targetDateLabel = formatMonthDayLabel(targetDate);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "今週のダッシュボード" })).toBeVisible();
    await page.getByRole("button", { name: "前の週へ" }).click();

    const band = page.getByRole("list", { name: "表示中の週の記録" });
    const targetDayButton = band.locator(`[data-date="${targetDate}"]`);
    await expect(band).toBeVisible();
    await expect(targetDayButton).toBeEnabled();
    await targetDayButton.click();

    await expect(page).toHaveURL(/\/weeks\/current\/input$/);
    expect(new URL(page.url()).search).toBe("");
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
    const selectedDateOption = page
      .getByRole("listbox", { name: "週内の日付候補" })
      .locator('[aria-selected="true"]');
    await expect(selectedDateOption).toContainText(targetDateLabel);
  });

  test("@smoke [Issue #1889] ダッシュボードの帯の下に今週の概況1行が表示される", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // 概況文で前週との比較を確認できるよう、前週と今週の分を保存しておく
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
    const nextWeekButton = page.getByRole("button", { name: "次の週へ" });
    await expect(nextWeekButton).toBeDisabled();
    await page.getByRole("button", { name: "前の週へ" }).click();
    await expect(nextWeekButton).toBeEnabled();
    await saveExpense(page, "前週比較用ストア", "10000");

    await nextWeekButton.click();
    await expect(nextWeekButton).toBeDisabled();
    await saveExpense(page, "今週比較用ストア", "3000");

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "今週のダッシュボード" })).toBeVisible();

    const band = page.getByRole("list", { name: "今週の記録" });
    const overview = page.getByTestId("dashboard-week-overview");
    const inputLink = page.getByRole("link", { name: "支出・収入を入力する" });
    await expect(band).toBeVisible();
    await expect(overview).toBeVisible({ timeout: 15_000 });
    await expect(overview).toHaveText("先週より 7,000円 少なめ");
    await expect(inputLink).toBeVisible();

    const bandBox = await band.boundingBox();
    const overviewBox = await overview.boundingBox();
    const inputLinkBox = await inputLink.boundingBox();
    expect(bandBox).not.toBeNull();
    expect(overviewBox).not.toBeNull();
    expect(inputLinkBox).not.toBeNull();
    expect(bandBox!.y + bandBox!.height).toBeLessThanOrEqual(overviewBox!.y);
    expect(overviewBox!.y + overviewBox!.height).toBeLessThanOrEqual(inputLinkBox!.y);

    await expect(page.getByRole("img", { name: /^前週との比較グラフ/ })).toHaveCount(0); // e2e-copy-drift: allow
    await expect(page.getByRole("img", { name: "週別支出推移グラフ" })).not.toBeVisible();
  });
});
