import { expect, test } from "@playwright/test";
import { formatYearLabel, getCurrentYear } from "../lib/domain/common/year";
import { gotoAuthenticated } from "./helpers/auth";
import { cleanupE2eExpenseEntries, cleanupTestReceipts } from "./helpers/cleanup";

test.describe("年次サマリー（Issue #541）", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAuthenticated(page);
    await cleanupE2eExpenseEntries({ page });
    await cleanupTestReceipts({ page });
  });

  test.afterEach(async ({ page }) => {
    await cleanupE2eExpenseEntries({ page });
    await cleanupTestReceipts({ page });
  });

  test("@smoke 年次の12か月一覧は同じ幅の横棒トラックを持ちキーボードで月次へ移れる", async ({
    page,
  }) => {
    const fixedNow = new Date("2026-08-12T03:00:00.000Z");
    await page.clock.setFixedTime(fixedNow);
    const currentYear = getCurrentYear(fixedNow);

    await page.goto(`/years/${currentYear}`);
    await expect(page.getByRole("heading", { name: "年次サマリー", level: 1 })).toBeVisible({
      timeout: 15_000,
    });

    const monthList = page.getByRole("list", { name: "月ごとの支出一覧" });
    await expect(monthList).toBeVisible();
    await expect(monthList.getByRole("listitem")).toHaveCount(12);
    const tracks = monthList.locator('[data-testid^="yearly-month-track-"]');
    await expect(tracks).toHaveCount(12);
    const trackWidths = await tracks.evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().width),
    );
    expect(new Set(trackWidths.map((width) => width.toFixed(2))).size).toBe(1);
    const augustLink = monthList.getByRole("link", { name: new RegExp(`${currentYear}年8月`) });
    await expect(augustLink).toBeVisible();

    let focusedWithTab = false;
    for (let index = 0; index < 80; index += 1) {
      await page.keyboard.press("Tab");
      focusedWithTab = await augustLink.evaluate((element) => element === document.activeElement);
      if (focusedWithTab) break;
    }

    expect(focusedWithTab).toBe(true);
    await expect(augustLink).toBeFocused();
    const focusOutline = await augustLink.evaluate((element) => {
      const style = window.getComputedStyle(element);
      return {
        style: style.outlineStyle,
        width: Number.parseFloat(style.outlineWidth),
      };
    });
    expect(focusOutline.style).toBe("solid");
    expect(focusOutline.width).toBeGreaterThanOrEqual(2);

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/months/${currentYear}-08`);
    await expect(page.getByRole("heading", { name: "月次サマリー", level: 1 })).toBeVisible();
  });

  test("@smoke 年次と月次を行き来できる", async ({ page }) => {
    const fixedNow = new Date("2026-08-12T03:00:00.000Z");
    await page.clock.setFixedTime(fixedNow);
    const currentYear = getCurrentYear(fixedNow);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "今週のダッシュボード", exact: true }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("link", { name: "今年の年次サマリーを見る", exact: true }).click();
    await expect(page).toHaveURL(`/years/${currentYear}`);

    await expect(page.getByRole("heading", { name: "年次サマリー", level: 1 })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "次年へ" })).toBeDisabled();
    await expect(page.getByRole("heading", { name: "月ごとの収支推移" })).toBeVisible();
    await expect(page.getByRole("button", { name: "収支の折れ線グラフ" })).toBeVisible();
    await expect(page.getByRole("button", { name: "カテゴリ別の積み上げ面グラフ" })).toBeVisible();

    await page.getByRole("link", { name: new RegExp(`${currentYear}年8月`) }).click();
    await expect(page).toHaveURL(`/months/${currentYear}-08`);
    await expect(page.getByRole("heading", { name: "月次サマリー", level: 1 })).toBeVisible();

    await page
      .getByRole("link", { name: `${formatYearLabel(currentYear)}の年次サマリーを見る` })
      .click();
    await expect(page).toHaveURL(`/years/${currentYear}`);
  });
});
