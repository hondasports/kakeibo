import { expect, test } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/auth";
import { cleanupE2eExpenseEntries, cleanupTestReceipts } from "./helpers/cleanup";
import { saveExpense } from "./helpers/expenseEntry";
import { expectNoContentOverflow, expectNoOverlapWithin } from "./helpers/viewport";

test.describe("月次サマリー（Issue #87）", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAuthenticated(page);
    // 日付別の支出・収入をテストで保存する前に、共有E2Eグループのデータを片付ける。
    await cleanupE2eExpenseEntries({ page });
    await cleanupTestReceipts({ page });
  });

  test.afterEach(async ({ page }) => {
    await cleanupE2eExpenseEntries({ page });
    await cleanupTestReceipts({ page });
  });

  test("@smoke 日付heatmapからその日の明細へ遷移して月全体へ戻れる", async ({ page }) => {
    const fixedNow = new Date("2026-08-12T03:00:00.000Z");
    await page.clock.setFixedTime(fixedNow);
    const currentMonth = "2026-08";
    const expenseTitle = `E2Eヒートマップ支出_${Date.now()}`;
    const incomeTitle = `E2Eヒートマップ収入_${Date.now()}`;

    await page.goto("/weeks/current/input");
    await page
      .getByRole("listbox", { name: "週内の日付候補" })
      .getByRole("option", { name: /8\/12/ })
      .click();
    await saveExpense(page, expenseTitle, "1234");

    await page.getByRole("tab", { name: "収入" }).click();
    await page.getByLabel("金額").fill("77777");
    await page.getByLabel("収入の内容・メモ").fill(incomeTitle);
    await page.getByRole("button", { name: "保存して次へ" }).click();
    await expect(page.getByLabel("金額")).toHaveValue("", { timeout: 10_000 });

    await page.goto(`/months/${currentMonth}`);
    await expect(page.getByRole("heading", { name: "支出カレンダー", level: 2 })).toBeVisible();

    const dayButton = page.locator('[data-date="2026-08-12"]');
    const noExpenseDayButton = page.locator('[data-date="2026-08-11"]');
    await expect(dayButton).toHaveAttribute("data-expense-intensity", /[1-4]/);
    await expect(dayButton).toHaveAttribute("data-has-income", "true");
    await expect(dayButton).toHaveAttribute(
      "aria-label",
      "2026年8月12日、支出1,234円、収入77,777円",
    );
    await expect(dayButton.getByText("1,234円")).toBeVisible();
    await expect(dayButton.getByText("7.8万円")).toBeVisible();
    await expect(noExpenseDayButton.getByText("支出なし")).toBeVisible();

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(dayButton.getByText("1,234円")).toBeHidden();
      await expect(dayButton.getByText("7.8万円")).toBeHidden();
      await expect(noExpenseDayButton.getByText("支出なし")).toBeHidden();
      const renderedDayText = await dayButton.evaluate((element) =>
        (element as HTMLElement).innerText.replace(/\s+/g, ""),
      );
      expect(renderedDayText).toBe("12");
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await dayButton.click();
    await expect(page).toHaveURL(`/months/${currentMonth}?date=${currentMonth}-12`);
    await expect(page.getByRole("heading", { name: "2026年8月12日の明細" })).toBeVisible();
    await expect(page.getByLabel("2026年8月12日の支出一覧")).toContainText(expenseTitle);
    await expect(page.getByLabel("2026年8月12日の収入一覧")).toContainText(incomeTitle);

    // Issue #1295: 狭いPC幅（900〜1199px）で支出・収入の一覧が枠からはみ出さないこと
    // Issue #1602: 操作ボタンが操作列からはみ出して金額に重ならないこと
    for (const width of [900, 1199, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [listName, title] of [
        ["2026年8月12日の支出一覧", expenseTitle],
        ["2026年8月12日の収入一覧", incomeTitle],
      ]) {
        const list = page.getByLabel(listName);
        await expect(list).toBeVisible();
        await expectNoContentOverflow(list);
        const row = list.getByTestId("receipt-row").filter({ hasText: title }).first();
        await expectNoOverlapWithin(row, ".receipt-row-amount", ".receipt-row-actions > *");
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.getByRole("button", { name: "月全体を見る" }).click();
    await expect(page).toHaveURL(`/months/${currentMonth}`);
  });
});
