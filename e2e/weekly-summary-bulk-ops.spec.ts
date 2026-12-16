import { expect, test } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/auth";
import { cleanupE2eExpenseEntries, cleanupTestReceipts } from "./helpers/cleanup";
import { saveExpense } from "./helpers/expenseEntry";
import { getTodayDateStringInJapan } from "../lib/domain/common/date";
import { getWeekStartDateForDate } from "./helpers/currentPeriod";
import {
  expectLocatorInsideContainer,
  expectNoContentOverflow,
  expectNoOverlapWithin,
} from "./helpers/viewport";

function uniqueName(prefix: string): string {
  return `${prefix}_${Date.now()}`;
}

test.describe("週次サマリーの一括操作（Issue #550）", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAuthenticated(page, "/weeks/current/input");
    await cleanupE2eExpenseEntries({ page });
    await cleanupTestReceipts({ page });
  });

  test.afterEach(async ({ page }) => {
    await cleanupE2eExpenseEntries({ page });
    await cleanupTestReceipts({ page });
  });

  test("@smoke [Issue #1775] 週間天気の帯から今日の支出行へキーボードで移る", async ({ page }) => {
    const targetDate = getTodayDateStringInJapan();
    const targetWeekStartDate = getWeekStartDateForDate(targetDate);
    const shop = uniqueName("QA週帯ジャンプ");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/weeks/current/input");
    await saveExpense(page, shop, "1100", { date: targetDate });

    await page.goto(`/weeks/${targetWeekStartDate}`);
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();

    const band = page.getByRole("list", { name: "今週の記録" });
    const targetDayButton = band.locator(`[data-date="${targetDate}"]`);
    await expect(band).toBeVisible();
    await expect(band.getByRole("listitem")).toHaveCount(7);
    await expect(targetDayButton).toBeEnabled();
    await expect(targetDayButton).toContainText("1件");
    await expect(targetDayButton).toContainText("1,100円");
    await expect(band.locator("button[disabled]").first()).toBeDisabled();

    await targetDayButton.focus();
    await page.keyboard.press("Enter");

    const targetRow = page.getByTestId("receipt-row").filter({ hasText: shop }).first();
    await expect(targetRow).toBeFocused();
    await expect(targetRow).toHaveCSS("outline-width", "2px");
    await expect(targetRow).toBeInViewport({ ratio: 1 });
  });

  test("@smoke 明細を選んでカテゴリ変更をプレビューし、削除は確認してから実行する", async ({
    page,
  }) => {
    const firstShop = uniqueName("QA一括A");
    const secondShop = uniqueName("QA一括B");

    await saveExpense(page, firstShop, "1100");
    await saveExpense(page, secondShop, "2200");

    await page.getByRole("link", { name: "履歴" }).click();
    await expect(page).toHaveURL(/\/weeks\/\d{4}-\d{2}-\d{2}$/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();

    const firstRow = page.getByTestId("receipt-row").filter({ hasText: firstShop }).first();
    const secondRow = page.getByTestId("receipt-row").filter({ hasText: secondShop }).first();
    await expect(firstRow).toBeVisible({ timeout: 15_000 });
    await expect(secondRow).toBeVisible();

    // Issue #1295: 狭いPC幅（900〜1199px）で選択・操作列つきの一覧が枠からはみ出さないこと
    // Issue #1602: 操作ボタン（編集・その他の操作）が操作列からはみ出して金額に重ならないこと
    const expenseList = page.getByRole("table", { name: "週次サマリーの支出一覧" });
    for (const width of [900, 1199, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(expenseList).toBeVisible();
      await expectNoContentOverflow(expenseList);
      await expectLocatorInsideContainer(expenseList.locator(".receipt-row").first(), expenseList);
      await expectNoOverlapWithin(firstRow, ".receipt-row-amount", ".receipt-row-actions > *");
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    await firstRow.getByRole("checkbox", { name: /を選択/ }).check();
    await secondRow.getByRole("checkbox", { name: /を選択/ }).check();
    await expect(page.getByText("明細2件を選択中")).toBeVisible();

    await page.getByRole("button", { name: "カテゴリを変更" }).click();
    const categoryDialog = page.getByRole("dialog");
    await expect(categoryDialog.getByText(/明細2件を/)).toBeVisible();
    await categoryDialog.getByLabel("変更後のカテゴリ").click();
    const categoryOption = page.getByRole("option").nth(1);
    const categoryName = (await categoryOption.innerText()).trim();
    await categoryOption.click();
    await expect(
      categoryDialog.getByText(`明細2件を「${categoryName}」へ変更します。`),
    ).toBeVisible();
    await categoryDialog.getByRole("button", { name: "キャンセル" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("明細2件を選択中")).toBeVisible();

    await page.getByRole("button", { name: "カテゴリを変更" }).click();
    await page.getByLabel("変更後のカテゴリ").click();
    await page.getByRole("option", { name: categoryName, exact: true }).click();
    await page.getByRole("button", { name: "変更する" }).click();
    await expect(page.getByText("明細2件のカテゴリを変更しました。")).toBeVisible();
    await expect(firstRow.getByText(categoryName)).toBeVisible();
    await expect(secondRow.getByText(categoryName)).toBeVisible();

    await firstRow.getByRole("checkbox", { name: /を選択/ }).check();
    await secondRow.getByRole("checkbox", { name: /を選択/ }).check();
    await page
      .locator(".receipt-bulk-actions")
      .getByRole("button", { name: "削除", exact: true })
      .click();
    const deleteDialog = page.getByRole("dialog");
    await expect(
      deleteDialog.getByRole("heading", { name: "明細2件を削除しますか？" }),
    ).toBeVisible();
    await expect(
      deleteDialog.getByText("削除すると元に戻せません。今週の集計からも外れます。"),
    ).toBeVisible();
    await deleteDialog.getByRole("button", { name: "削除する" }).click();
    await expect(page.getByText("明細2件を削除しました。")).toBeVisible();
    await expect(page.getByTestId("receipt-row").filter({ hasText: firstShop })).toHaveCount(0);
    await expect(page.getByTestId("receipt-row").filter({ hasText: secondShop })).toHaveCount(0);
  });
});
