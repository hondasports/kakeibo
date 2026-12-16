import { expect, test, type Locator } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/auth";
import { cleanupE2eExpenseEntries, cleanupTestReceipts } from "./helpers/cleanup";
import { saveExpense } from "./helpers/expenseEntry";
import { expectNoContentOverflow, expectNoOverlapWithin } from "./helpers/viewport";

async function expectFlatSurface(surface: Locator) {
  const style = await surface.evaluate((element) => {
    const computedStyle = window.getComputedStyle(element);
    return {
      backgroundColor: computedStyle.backgroundColor,
      borderTopLeftRadius: computedStyle.borderTopLeftRadius,
      borderTopRightRadius: computedStyle.borderTopRightRadius,
      borderTopWidth: computedStyle.borderTopWidth,
      boxShadow: computedStyle.boxShadow,
    };
  });
  expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)");
  expect(style.borderTopLeftRadius).toBe("0px");
  expect(style.borderTopRightRadius).toBe("0px");
  expect(style.borderTopWidth).toBe("1px");
  expect(style.boxShadow).toBe("none");
}

async function expectWeekRowsAligned(calendar: Locator) {
  const rowColumnLefts = await calendar.evaluate((element) =>
    Array.from(element.querySelectorAll('ol[role="list"]')).map((row) =>
      Array.from(row.children).map((cell) =>
        Math.round((cell as HTMLElement).getBoundingClientRect().left),
      ),
    ),
  );
  expect(rowColumnLefts.length).toBeGreaterThanOrEqual(5);
  const [firstRow, ...restRows] = rowColumnLefts;
  expect(firstRow).toHaveLength(7);
  for (const row of restRows) {
    expect(row).toEqual(firstRow);
  }
}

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

  test("@smoke 週の帯からその日の明細へ遷移して月全体へ戻れる", async ({ page }) => {
    const fixedNow = new Date("2026-08-12T03:00:00.000Z");
    const expenseTitle = `E2E週の帯支出_${Date.now()}`;
    const previousExpenseTitle = `E2E週の帯前日支出_${Date.now()}`;
    const incomeTitle = `E2E週の帯収入_${Date.now()}`;
    await page.clock.setFixedTime(fixedNow);
    const currentMonth = "2026-08";

    await page.goto("/weeks/current/input");
    await saveExpense(page, previousExpenseTitle, "500", { date: "2026-08-11" });
    await page
      .getByRole("listbox", { name: "週内の日付候補" })
      .getByRole("option", { name: /8\/12/ })
      .click();
    await saveExpense(page, expenseTitle, "1234");

    await page.getByRole("tab", { name: "収入" }).click();
    await page.getByLabel("金額").fill("77777");
    await page.getByLabel("収入の内容・メモ").fill(incomeTitle);
    await page.getByRole("button", { name: "保存する" }).click();
    await expect(page.getByLabel("金額")).toHaveValue("", { timeout: 10_000 });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/months/${currentMonth}`);
    await expect(page.getByRole("heading", { name: "週ごとの支出", level: 2 })).toBeVisible();

    const calendar = page.getByRole("region", { name: "2026年8月の週ごとの支出" });
    const dayButton = page.locator('[data-date="2026-08-12"]');
    const previousDayButton = page.locator('[data-date="2026-08-11"]');
    const noExpenseDayButton = page.locator('[data-date="2026-08-10"]');
    await expect(calendar).toBeVisible();
    await expect(dayButton).toHaveAttribute("aria-label", "2026年8月12日、支出1件、合計1,234円");

    const weekRows = calendar.getByRole("list", { name: /の週$/ });
    await expect(weekRows.first()).toBeVisible();
    const weekRowCount = await weekRows.count();
    expect(weekRowCount).toBeGreaterThanOrEqual(5);
    for (let index = 0; index < weekRowCount; index += 1) {
      await expect(weekRows.nth(index).getByRole("listitem")).toHaveCount(7);
    }
    await expectWeekRowsAligned(calendar);

    const outsideDays = calendar.locator('[data-in-month="false"]');
    await expect(outsideDays.first()).toBeVisible();
    const outsideDayCount = await outsideDays.count();
    expect(outsideDayCount).toBeGreaterThan(0);
    for (const index of [0, outsideDayCount - 1]) {
      const outsideDay = outsideDays.nth(index);
      await expect(outsideDay).toBeDisabled();
      await expect(outsideDay).toContainText("月外");
      await expect(outsideDay).not.toContainText("件");
      await expect(outsideDay).not.toContainText("円");
    }

    await expect(dayButton.getByText("1件")).toBeVisible();
    await expect(dayButton.getByText("1,234円")).toBeVisible();
    await expect(previousDayButton).toHaveAttribute(
      "aria-label",
      "2026年8月11日、支出1件、合計500円",
    );
    await expect(dayButton.getByText("77,777円")).toHaveCount(0);
    await expect(noExpenseDayButton).toHaveAttribute("aria-label", "2026年8月10日、記録なし");
    await expect(noExpenseDayButton.getByText("—", { exact: true })).toBeVisible();

    const todayCountBox = await dayButton.getByText("1件").boundingBox();
    const previousCountBox = await previousDayButton.getByText("1件").boundingBox();
    expect(todayCountBox).not.toBeNull();
    expect(previousCountBox).not.toBeNull();
    expect(Math.round(todayCountBox!.y)).toBe(Math.round(previousCountBox!.y));

    await expectFlatSurface(page.getByTestId("monthly-summary-metrics"));
    await expectFlatSurface(page.getByTestId("monthly-category-breakdown"));

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(dayButton.getByText("1件")).toBeVisible();
      await expect(dayButton.getByText("1,234円")).toBeHidden();
      await expect(noExpenseDayButton.getByText("—", { exact: true })).toBeVisible();
    }

    await page.setViewportSize({ width: 390, height: 844 });
    let dayButtonFocused = false;
    for (let index = 0; index < 80; index += 1) {
      dayButtonFocused = await dayButton.evaluate((element) => document.activeElement === element);
      if (dayButtonFocused) break;
      await page.keyboard.press("Tab");
    }
    expect(dayButtonFocused).toBe(true);
    const focusOutline = await dayButton.evaluate((element) => {
      const computedStyle = window.getComputedStyle(element);
      return {
        outlineColor: computedStyle.outlineColor,
        outlineOffset: computedStyle.outlineOffset,
        outlineStyle: computedStyle.outlineStyle,
        outlineWidth: computedStyle.outlineWidth,
      };
    });
    expect(focusOutline).toEqual({
      outlineColor: "rgb(255, 255, 255)",
      outlineOffset: "-2px",
      outlineStyle: "solid",
      outlineWidth: "2px",
    });

    await page.keyboard.press("Enter");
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
