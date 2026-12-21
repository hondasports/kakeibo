import { test, expect, type Locator, type Page } from "@playwright/test";
import { expectMinTapTarget } from "./helpers/accessibility";
import {
  bypassClerkBotDetection,
  getCurrentClerkTokenIdentifier,
  gotoAuthenticated,
} from "./helpers/auth";
import { cleanupAiExpenseQueue, cleanupLineLink, cleanupTestCategories } from "./helpers/cleanup";
import { DEFAULT_CATEGORY_OPTIONS } from "./helpers/categoryOptions";
import { seedTaxReviewDraftByUser } from "./helpers/seed";
import {
  countTextLines,
  expectLocatorInsideViewport,
  expectLocatorLeftInsideViewport,
  expectNoContentOverflow,
  expectNoHorizontalOverflow,
} from "./helpers/viewport";

/** Issue #354 スクショ相当の SP 幅 */
const MOBILE_VIEWPORT = { width: 406, height: 687 };

/** 遷移アニメーション中は位置が動き続けるため、連続2回の測定値が一致するまで待つ */
async function waitForStableBounds(...locators: Locator[]) {
  let previous = "";
  await expect
    .poll(
      async () => {
        const rects = await Promise.all(locators.map((locator) => locator.boundingBox()));
        const current = JSON.stringify(rects);
        const stable = previous === current;
        previous = current;
        return stable;
      },
      { timeout: 10_000 },
    )
    .toBe(true);
}

type ElementRect = {
  bottom: number;
  left: number;
  right: number;
  top: number;
};

async function getElementRect(locator: Locator): Promise<ElementRect> {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { bottom: rect.bottom, left: rect.left, right: rect.right, top: rect.top };
  });
}

function expectRectsDoNotOverlap(first: ElementRect, second: ElementRect) {
  const overlapX = Math.min(first.right, second.right) - Math.max(first.left, second.left);
  const overlapY = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
  expect(overlapX > 0.5 && overlapY > 0.5).toBe(false);
}

type RectLike = {
  height: number;
  top: number;
};

function visualRowIndexes(rects: RectLike[]) {
  const groups: { center: number; indexes: number[] }[] = [];
  rects.forEach((rect, index) => {
    const center = rect.top + rect.height / 2;
    const group = groups.find((candidate) => Math.abs(candidate.center - center) <= 8);
    if (group) {
      group.indexes.push(index);
      group.center = (group.center * (group.indexes.length - 1) + center) / group.indexes.length;
      return;
    }
    groups.push({ center, indexes: [index] });
  });
  return groups.sort((a, b) => a.center - b.center).map((group) => group.indexes);
}

async function expectCategorySummaryInTwoRows(row: Locator) {
  const summary = row.locator(".category-settings-summary");
  await expect(summary).toBeVisible();

  await expect
    .poll(async () => {
      const rects = await summary.evaluate((element) =>
        Array.from(element.children).map((child) => {
          const rect = child.getBoundingClientRect();
          return { height: rect.height, top: rect.top };
        }),
      );
      return visualRowIndexes(rects);
    })
    .toEqual([[0], [1, 2]]);
}

async function expectCategoryTouchTargets(row: Locator, categoryName: string) {
  for (const name of [
    `${categoryName}を上に移動`,
    `${categoryName}を下に移動`,
    `${categoryName}を編集`,
  ]) {
    const button = row.getByRole("button", { name });
    await expect(button).toBeVisible();
    await expectMinTapTarget(button, { width: true });
  }
}

async function expectLedgerActionHeights(ledger: Locator, minimumHeight: number) {
  const tooSmall = await ledger.locator(".MuiButton-root, .MuiIconButton-root").evaluateAll(
    (elements, minimum) =>
      elements
        .filter((element) => {
          const style = window.getComputedStyle(element);
          return element.getClientRects().length > 0 && style.visibility !== "hidden";
        })
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            height: rect.height,
            label:
              element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "(labelなし)",
          };
        })
        .filter(({ height }) => height + 0.5 < minimum),
    minimumHeight,
  );
  expect(tooSmall).toEqual([]);
}

async function expectSameHeight(locator: Locator, reference: Locator) {
  await expect
    .poll(
      async () => {
        const [height, referenceHeight] = await Promise.all([
          locator.evaluate((element) => element.getBoundingClientRect().height),
          reference.evaluate((element) => element.getBoundingClientRect().height),
        ]);
        return Math.abs(height - referenceHeight);
      },
      { timeout: 5000 },
    )
    .toBeLessThanOrEqual(1);
}

test.describe("システム招待受け入れのSPレイアウト（Issue #1785）", () => {
  test("@public @smoke 390px・320pxで横スクロールなくロゴと初回の流れを表示する", async ({
    page,
  }) => {
    await bypassClerkBotDetection(page);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/invitations/accept");

      await expect(
        page.getByRole("heading", { name: "Suzumemoへのご招待", level: 1 }),
      ).toBeVisible();
      await expect(page.getByRole("img", { name: "Suzumemo スズメモ" })).toBeVisible();
      await expect(page.getByRole("list", { name: "はじめての流れ" })).toBeVisible();
      await expect(page.getByText("1. サインイン")).toHaveAttribute("aria-current", "step");
      await expect(page.getByText(/招待リンクが見つかりませんでした/)).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await expectLocatorInsideViewport(page.locator(".auth-panel"));
      await expectLocatorLeftInsideViewport(page.locator(".auth-panel"));
    }
  });
});

/**
 * レスポンシブ表示 E2E テスト（Issue #20「MVPレスポンシブ確認」の受け入れ確認）
 * レシート・カテゴリを作成しないため cleanup は持たない。
 */

test.describe("レスポンシブ表示（Issue #20）", () => {
  test("@smoke シナリオR-3: 320px・390px・900pxで設定台帳が横にはみ出さない", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await gotoAuthenticated(page, "/settings");

    for (const viewport of [
      { width: 320, height: 844 },
      { width: 390, height: 844 },
      { width: 900, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/settings");

      await expect(page.getByRole("heading", { name: "設定", level: 1 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "この家計簿", level: 2 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "自分の設定", level: 2 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "グループ", level: 2 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "カテゴリ", level: 2 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "週の設定", level: 2 })).toBeVisible();
      const ledger = page.getByTestId("settings-ledger");
      const weekdayPreview = page.getByTestId("weekday-order-preview");
      await expect(weekdayPreview).toBeVisible();
      await expect(weekdayPreview.getByRole("listitem")).toHaveCount(7);

      await ledger.getByRole("button", { name: "管理する" }).click();
      await expect(page.getByTestId("group-info-section")).toBeVisible();
      await ledger.getByRole("button", { name: "カテゴリを追加", exact: true }).click();
      await expect(page.getByRole("textbox", { name: "新しいカテゴリ名" })).toBeVisible();

      await expectNoHorizontalOverflow(page);
      await expectNoContentOverflow(weekdayPreview);
      await expectLocatorInsideViewport(ledger);
      await expectLedgerActionHeights(ledger, viewport.width < 900 ? 44 : 40);
    }
  });

  test("@smoke シナリオR-4: 406px viewport で入力画面が横スクロールせず主要要素が表示される", async ({
    page,
  }) => {
    await gotoAuthenticated(page);
    await page.setViewportSize(MOBILE_VIEWPORT);

    const bottomNavigation = page.getByRole("navigation", { name: "ボトムナビゲーション" });
    await bottomNavigation.getByRole("link", { name: "入力" }).click();
    await expect(page).toHaveURL("/weeks/current/input");

    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
    await expect(page.getByRole("tab", { name: "支出" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tab", { name: "収入" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "レシート入力" })).toBeVisible();
    const queueSection = page.locator("section.ai-expense-queue");
    const addReceiptButton = queueSection.getByRole("button", { name: "画像を読み取る" }).first();
    const cameraButton = queueSection.getByRole("button", { name: "カメラで撮影" });
    await expect(addReceiptButton).toBeVisible();
    await expect(cameraButton).toBeVisible();

    const shopNameInput = page.getByLabel("店舗名 / 支払先");
    const amountInput = page.getByLabel("合計金額");
    const categoryList = page.getByRole("listbox", { name: "カテゴリ候補" });
    const memoInput = page.getByLabel("メモ");
    const dayList = page.getByRole("listbox", { name: "週内の日付候補" });
    const saveButton = page.getByRole("button", { name: "保存する" });
    const band = page.getByRole("list", { name: "今週の記録" });
    await expect(band).toBeVisible();
    await expect(band.getByRole("listitem")).toHaveCount(7);
    await expect(band.getByRole("listitem").filter({ hasText: "入力" })).toHaveCount(1);
    await expect(shopNameInput).toBeVisible();
    await expect(amountInput).toBeVisible();
    await expect(categoryList).toBeVisible();
    await expect(memoInput).toBeVisible();
    await expect(dayList).toBeVisible();
    await expect(saveButton).toBeVisible();

    const [amountRect, categoryRect, shopNameRect, memoRect, dayRect] = await Promise.all([
      amountInput.boundingBox(),
      categoryList.boundingBox(),
      shopNameInput.boundingBox(),
      memoInput.boundingBox(),
      dayList.boundingBox(),
    ]);
    if (!amountRect || !categoryRect || !shopNameRect || !memoRect || !dayRect) {
      throw new Error("入力欄の位置を取得できませんでした");
    }
    expect(amountRect.y).toBeLessThan(categoryRect.y);
    expect(categoryRect.y).toBeLessThan(shopNameRect.y);
    expect(shopNameRect.y).toBeLessThan(memoRect.y);
    expect(memoRect.y).toBeLessThan(dayRect.y);

    for (const touchTarget of [
      page.getByRole("button", { name: "前の週へ" }),
      page.getByRole("button", { name: "次の週へ" }),
      addReceiptButton,
      cameraButton,
      categoryList.getByRole("option").first(),
      dayList.locator('[aria-selected="true"]'),
      saveButton,
    ]) {
      await expectMinTapTarget(touchTarget);
    }

    await waitForStableBounds(queueSection, shopNameInput, saveButton, bottomNavigation);

    await expectNoHorizontalOverflow(page);
    await expectLocatorInsideViewport(band);
    await expectLocatorInsideViewport(queueSection);
    await expectLocatorInsideViewport(addReceiptButton);
    await expectLocatorInsideViewport(cameraButton);
    await expectLocatorInsideViewport(shopNameInput);
    await expectLocatorInsideViewport(amountInput);
    await expectLocatorInsideViewport(categoryList);
    await expectLocatorInsideViewport(saveButton);
    await expectLocatorLeftInsideViewport(saveButton);
    expectRectsDoNotOverlap(
      await getElementRect(saveButton),
      await getElementRect(bottomNavigation),
    );

    await page.getByRole("tab", { name: "収入" }).click();
    await expect(page.getByLabel("金額")).toBeVisible();
    await expect(page.getByLabel("収入の内容・メモ")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("@smoke シナリオR-4c: 406px viewport で入力ワークベンチが横スクロールせず登録済みがフォームの後", async ({
    page,
  }) => {
    await gotoAuthenticated(page);
    await page.setViewportSize(MOBILE_VIEWPORT);
    await page.goto("/__e2e__/input-workbench");

    const queueSection = page.locator("section.ai-expense-queue");
    const addReceiptButton = queueSection.getByRole("button", { name: "画像を読み取る" }).first();
    const cameraButton = queueSection.getByRole("button", { name: "カメラで撮影" });
    const shopNameInput = page.getByLabel("店舗名 / 支払先");
    const registeredRegion = page.getByRole("region", { name: "登録済み" });

    await expect(addReceiptButton).toBeVisible();
    await expect(cameraButton).toBeVisible();
    await expect(shopNameInput).toBeVisible();
    await expect(registeredRegion).toBeVisible();
    await expect(registeredRegion.getByText("ジャパン 明石稲美店")).toBeVisible();

    await waitForStableBounds(addReceiptButton, shopNameInput, registeredRegion);

    await expectNoHorizontalOverflow(page);
    await expectLocatorInsideViewport(addReceiptButton);
    await expectLocatorInsideViewport(cameraButton);
    await expectLocatorInsideViewport(shopNameInput);
    await expectLocatorInsideViewport(registeredRegion);
    await expectLocatorInsideViewport(registeredRegion.getByText("ジャパン 明石稲美店"));

    const addReceiptY = await addReceiptButton.evaluate(
      (element) => element.getBoundingClientRect().y,
    );
    const shopNameY = await shopNameInput.evaluate((element) => element.getBoundingClientRect().y);
    const registeredY = await registeredRegion.evaluate(
      (element) => element.getBoundingClientRect().y,
    );
    expect(addReceiptY).toBeLessThan(shopNameY);
    expect(shopNameY).toBeLessThan(registeredY);
  });

  test("@smoke シナリオR-4d: PC・SP幅でレシート入力見出しが1行でボタンと重ならない", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoAuthenticated(page, "/__e2e__/input-workbench");

    const heading = page.getByRole("heading", { name: "レシート入力" });
    const queueSection = page.locator("section.ai-expense-queue");
    const addReceiptButton = queueSection.getByRole("button", { name: "画像を読み取る" }).first();
    const cameraButton = queueSection.getByRole("button", { name: "カメラで撮影" });

    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 900, height: 900 },
      { width: 390, height: 844 },
      { width: 320, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(heading).toBeVisible();
      await expect(addReceiptButton).toBeVisible();
      await expect(cameraButton).toBeVisible();
      await waitForStableBounds(heading, addReceiptButton, cameraButton);

      await expectNoHorizontalOverflow(page);
      await expectLocatorInsideViewport(addReceiptButton);
      await expectLocatorInsideViewport(cameraButton);

      const headingMetrics = await heading.evaluate((element) => {
        const style = window.getComputedStyle(element);
        return {
          height: element.getBoundingClientRect().height,
          lineHeight: Number.parseFloat(style.lineHeight),
          whiteSpace: style.whiteSpace,
        };
      });
      expect(headingMetrics.whiteSpace).toBe("nowrap");
      expect(headingMetrics.height).toBeLessThan(headingMetrics.lineHeight * 1.5);

      const headingRect = await getElementRect(heading);
      const addReceiptRect = await getElementRect(addReceiptButton);
      const cameraRect = await getElementRect(cameraButton);
      expectRectsDoNotOverlap(headingRect, addReceiptRect);
      expectRectsDoNotOverlap(headingRect, cameraRect);
    }
  });

  test("@smoke シナリオR-4e: 確認待ちがあり登録済み0件では登録済みの空枠を表示しない", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/__e2e__/input-workbench?registered=0");

    const reviewRegion = page.getByRole("region", { name: "確認待ち" });
    const reviewToggle = page.getByRole("button", { name: "確認する（1件）" });
    const shopNameInput = page.getByLabel("店舗名 / 支払先");
    const workbench = page.locator(".input-workbench--expense");
    const form = page.locator(".input-workbench-form");
    const activeBlock = page.locator(".input-workbench-queue-active");
    const registeredBlock = page.locator(".input-workbench-queue-registered");
    const registeredRegion = page.getByRole("region", { name: "登録済み" });

    for (const viewport of [
      { width: 320, height: 844 },
      { width: 390, height: 844 },
      { width: 1280, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(shopNameInput).toBeVisible();
      await expect(registeredBlock).toHaveCount(0);
      await expect(registeredRegion).toHaveCount(0);
      await expectNoHorizontalOverflow(page);

      if (viewport.width < 900) {
        await expect(reviewToggle).toBeVisible();
        await expect(reviewToggle).toHaveAttribute("aria-expanded", "false");
        await expect(reviewRegion).toBeHidden();

        const bottomDelta = await workbench.evaluate((workbenchElement) => {
          const formElement = workbenchElement.querySelector(".input-workbench-form");
          if (!formElement) return Number.POSITIVE_INFINITY;
          return Math.abs(
            workbenchElement.getBoundingClientRect().bottom -
              formElement.getBoundingClientRect().bottom,
          );
        });
        expect(bottomDelta).toBeLessThanOrEqual(2);
      } else {
        await expect(reviewRegion).toBeVisible();
        const formBox = await form.boundingBox();
        const activeBox = await activeBlock.boundingBox();
        if (!formBox || !activeBox) {
          throw new Error("入力フォームまたはキュー領域の位置を取得できませんでした");
        }
        expect(formBox.x).toBeLessThan(activeBox.x);
      }
    }
  });

  test("@smoke シナリオR-5: 320px・390pxで月次・年次ナビの今月・今年が分かり横にはみ出さない", async ({
    page,
  }) => {
    await gotoAuthenticated(page);
    await page.clock.setFixedTime(new Date("2026-08-12T03:00:00.000Z"));

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });

      await page.goto("/months/2026-07");
      await expect(page.getByRole("heading", { name: "月次サマリー", level: 1 })).toBeVisible({
        timeout: 15_000,
      });
      const monthNavigator = page.locator(".month-navigator");
      const currentMonthButton = page.getByRole("button", { name: "今月へ" });
      const previousMonthButton = page.getByRole("button", { name: "前月へ" });
      const monthPickerInput = page.getByLabel("2026年7月を選択");
      await expect(monthNavigator).toBeVisible();
      await expect(currentMonthButton).toBeEnabled();
      await expect(currentMonthButton.getByText("今月", { exact: true })).toBeVisible();
      await expect(monthPickerInput).toBeVisible();
      await waitForStableBounds(
        monthNavigator,
        currentMonthButton,
        previousMonthButton,
        monthPickerInput,
      );
      await expectSameHeight(currentMonthButton, previousMonthButton);
      await expectNoContentOverflow(monthNavigator);
      await expectNoContentOverflow(monthPickerInput);
      await expectLocatorInsideViewport(monthNavigator);
      await expectLocatorLeftInsideViewport(monthNavigator);

      const monthlyBand = page.getByRole("region", { name: "2026年7月の週ごとの支出" });
      await expect(monthlyBand).toBeVisible();
      const monthlyWeekRows = monthlyBand.getByRole("list", { name: /の週$/ });
      await expect(monthlyWeekRows.first()).toBeVisible();
      const monthlyWeekRowCount = await monthlyWeekRows.count();
      expect(monthlyWeekRowCount).toBeGreaterThanOrEqual(5);
      for (let index = 0; index < monthlyWeekRowCount; index += 1) {
        await expect(monthlyWeekRows.nth(index).getByRole("listitem")).toHaveCount(7);
      }
      await expectMinTapTarget(monthlyBand.locator(".monthly-week-band-day").first());
      await expectNoContentOverflow(monthlyBand);
      await expectLocatorInsideViewport(monthlyBand);
      await expectLocatorLeftInsideViewport(monthlyBand);
      await expectNoHorizontalOverflow(page);

      await page.goto("/years/2025");
      await expect(page.getByRole("heading", { name: "年次サマリー", level: 1 })).toBeVisible({
        timeout: 15_000,
      });
      const yearNavigator = page.locator(".year-navigator");
      const currentYearButton = page.getByRole("button", { name: "今年へ" });
      const previousYearButton = page.getByRole("button", { name: "前年へ" });
      const yearPickerInput = page.getByLabel("2025年を選択");
      await expect(yearNavigator).toBeVisible();
      await expect(currentYearButton).toBeEnabled();
      await expect(currentYearButton.getByText("今年", { exact: true })).toBeVisible();
      await expect(yearPickerInput).toBeVisible();
      await waitForStableBounds(
        yearNavigator,
        currentYearButton,
        previousYearButton,
        yearPickerInput,
      );
      await expectSameHeight(currentYearButton, previousYearButton);
      await expectNoContentOverflow(yearNavigator);
      await expectNoContentOverflow(yearPickerInput);
      await expectLocatorInsideViewport(yearNavigator);
      await expectLocatorLeftInsideViewport(yearNavigator);

      const monthList = page.getByRole("list", { name: "月ごとの支出一覧" });
      await expect(monthList).toBeVisible();
      await expect(monthList.getByRole("listitem")).toHaveCount(12);
      await expectNoContentOverflow(monthList);
      await expectLocatorInsideViewport(monthList);
      await expectLocatorLeftInsideViewport(monthList);
      await expectNoHorizontalOverflow(page);
    }
  });

  test("@smoke シナリオR-6: 900px・1024px・1280px・SPで入力フォームが潰れず狭いPCではフォームが先", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/weeks/current/input");

    for (const viewport of [
      { width: 900, height: 900 },
      { width: 1024, height: 900 },
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
      { width: 320, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(page.getByRole("tab", { name: "支出" })).toHaveAttribute(
        "aria-selected",
        "true",
      );

      if (viewport.width >= 900) {
        const openSidebarButton = page.getByRole("button", { name: "サイドバーを開く" });
        if (await openSidebarButton.isVisible()) {
          await openSidebarButton.click();
        }
        await expect(page.getByRole("button", { name: "サイドバーを閉じる" })).toBeVisible();
      }

      const band = page.getByRole("list", { name: "今週の記録" });
      await expect(band).toBeVisible();
      await expect(band.getByRole("listitem")).toHaveCount(7);
      await expectLocatorInsideViewport(band);

      const dayOptions = page.getByRole("listbox", { name: "週内の日付候補" }).getByRole("option");
      await expect(dayOptions.first()).toBeVisible();
      await expect(dayOptions).toHaveCount(7);
      for (let index = 0; index < 7; index += 1) {
        await expectNoContentOverflow(dayOptions.nth(index));
      }

      const categoryList = page.getByRole("listbox", { name: "カテゴリ候補" });
      for (const category of DEFAULT_CATEGORY_OPTIONS) {
        const categoryOption = categoryList.getByRole("option", { name: category.namePattern });
        await expect(categoryOption).toHaveCount(1);
        await expect(categoryOption).toBeVisible();
        await expectNoContentOverflow(categoryOption);
      }

      await expectNoContentOverflow(page.getByRole("button", { name: "お気に入りから入力" }));
      await expectNoContentOverflow(page.getByRole("button", { name: "お気に入りに保存" }));

      if (viewport.width === 900 || viewport.width === 1024) {
        const queueSection = page.locator("section.ai-expense-queue");
        const shopNameInput = page.getByLabel("店舗名 / 支払先");
        await expect(queueSection).toBeVisible();
        await expect(shopNameInput).toBeVisible();
        await waitForStableBounds(queueSection, shopNameInput);

        const queueY = await queueSection.evaluate((element) => element.getBoundingClientRect().y);
        const shopNameY = await shopNameInput.evaluate(
          (element) => element.getBoundingClientRect().y,
        );
        expect(shopNameY).toBeLessThan(queueY);
      }

      await expectNoHorizontalOverflow(page);
    }
  });

  test("@smoke シナリオR-7: 390×844で確認待ち2件でも店舗名入力が初期表示で下部ナビに隠れず開閉で全セクションを表示する", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoAuthenticated(page, "/__e2e__/input-workbench?registered=0&review=2");

    const reviewCount = page.locator(".ai-expense-queue-status-summary").getByText("確認待ち 2件");
    const reviewToggle = page.getByRole("button", { name: "確認する（2件）" });
    const reviewRegion = page.getByRole("region", { name: "確認待ち" });
    const readyRegion = page.getByRole("region", { name: "登録できます" });
    const failedRegion = page.getByRole("region", { name: "読み取り失敗" });
    const clearButton = page.getByRole("button", { name: "未登録の画像をクリア（4件）" });
    const registerButton = page.getByRole("button", { name: /まとめて登録/ });
    const form = page.locator(".input-workbench-form");
    const shopNameInput = page.getByLabel("店舗名 / 支払先");
    const bottomNavigation = page.getByRole("navigation", { name: "ボトムナビゲーション" });

    await expect(reviewCount).toBeVisible();
    await expect(reviewToggle).toBeVisible();
    await expect(reviewToggle).toHaveAttribute("aria-expanded", "false");
    await expect(reviewRegion).toBeHidden();
    await expect(readyRegion).toBeHidden();
    await expect(failedRegion).toBeHidden();
    await expect(clearButton).toBeHidden();
    await expect(registerButton).toBeHidden();
    await expect(shopNameInput).toBeVisible();
    await expect(bottomNavigation).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await waitForStableBounds(reviewCount, reviewToggle, shopNameInput, bottomNavigation);

    const [reviewCountBox, reviewToggleBox, formBox, shopNameInputBox, bottomNavigationBox] =
      await Promise.all([
        reviewCount.boundingBox(),
        reviewToggle.boundingBox(),
        form.boundingBox(),
        shopNameInput.boundingBox(),
        bottomNavigation.boundingBox(),
      ]);
    if (
      !reviewCountBox ||
      !reviewToggleBox ||
      !formBox ||
      !shopNameInputBox ||
      !bottomNavigationBox
    ) {
      throw new Error("確認待ち・入力フォーム・下部ナビの位置を取得できませんでした");
    }

    expect(reviewCountBox.y + reviewCountBox.height).toBeLessThanOrEqual(formBox.y);
    expect(reviewToggleBox.y + reviewToggleBox.height).toBeLessThanOrEqual(formBox.y);
    expect(shopNameInputBox.y).toBeGreaterThanOrEqual(0);
    expect(shopNameInputBox.y + shopNameInputBox.height).toBeLessThanOrEqual(bottomNavigationBox.y);

    await reviewToggle.click();
    await expect(reviewToggle).toHaveAttribute("aria-expanded", "true");
    await expect(reviewRegion).toBeVisible();
    await expect(readyRegion).toBeVisible();
    await expect(failedRegion).toBeVisible();
    await expect(clearButton).toBeVisible();
    await expect(registerButton).toBeVisible();
  });
});

test.describe("使い方のSPレイアウト（Issue #1782）", () => {
  test("@smoke 320px・390pxで使い方が横スクロールせず主要導線のタップ領域を保つ", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/guide");

    const expectMinHeight = async (locator: Locator) => {
      await expect(locator).toBeVisible();
      await expectMinTapTarget(locator);
    };

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });

      const guideMain = page.locator(".app-main").first();
      await expect(page.getByRole("heading", { name: "使い方", level: 1 })).toBeVisible();
      const flow = page.getByRole("list", { name: "使い方の流れ" });
      await expect(flow).toBeVisible();
      await expect(flow.locator(":scope > li").first()).toBeVisible();

      await expectNoHorizontalOverflow(page);
      await expectNoContentOverflow(flow);
      await expectLocatorInsideViewport(flow);
      await expectLocatorLeftInsideViewport(flow);

      for (const name of ["支出・収入を入力する", "今月の月次サマリーを見る", "履歴検索", "設定"]) {
        await expectMinHeight(guideMain.getByRole("link", { name }));
      }
    }
  });
});

test.describe("履歴検索のSPレイアウト（Issue #1778）", () => {
  test("@smoke 320px・390pxで横スクロールなく絞り込み操作のタップ領域を保つ", async ({ page }) => {
    await gotoAuthenticated(page, "/search");

    const expectMinHeight = async (locator: Locator) => {
      await expect(locator).toBeVisible();
      await expectMinTapTarget(locator);
    };

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.getByRole("heading", { name: "履歴検索", level: 1 })).toBeVisible({
        timeout: 15_000,
      });
      await expectNoHorizontalOverflow(page);

      const filterToggle = page.getByRole("button", { name: /絞り込み条件を/ });
      await expectMinHeight(filterToggle);
      if ((await filterToggle.getAttribute("aria-expanded")) === "false") {
        await filterToggle.click();
      }
      await expect(filterToggle).toHaveAttribute("aria-expanded", "true");

      const sortGroup = page.getByRole("group", { name: "並び順" });
      await expect(sortGroup).toBeVisible();
      await expectMinHeight(sortGroup.getByRole("button", { name: "日付が新しい順" }));
      await expectMinHeight(sortGroup.getByRole("button", { name: "日付が古い順" }));
      await expectMinHeight(sortGroup.getByRole("button", { name: "金額が大きい順" }));
      await expectMinHeight(page.getByRole("button", { name: "期間を指定しない" }));
      await expectNoHorizontalOverflow(page);
    }
  });
});

test.describe("設定カテゴリのSPレイアウト（Issue #1735）", () => {
  test.afterEach(async ({ page }) => {
    await cleanupTestCategories({ page });
  });

  test("@smoke 390pxでカテゴリ1件を2行に収め、320pxで長い名前を折り返しPC表示を保つ", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoAuthenticated(page, "/settings");
    await expect(page.getByRole("heading", { name: "カテゴリ", level: 2 })).toBeVisible();

    const foodRow = page.getByRole("listitem", { name: "カテゴリ 食費" });
    await expect(foodRow).toBeVisible();
    await expectCategorySummaryInTwoRows(foodRow);
    await expectCategoryTouchTargets(foodRow, "食費");
    await expectNoHorizontalOverflow(page);

    const longName = "E2Eカテゴリ-ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef";
    await page.getByRole("button", { name: "カテゴリを追加" }).click();
    await page.getByRole("textbox", { name: "新しいカテゴリ名" }).fill(longName);
    await page.getByRole("button", { name: "追加する" }).click();
    const longRow = page.getByRole("listitem", { name: `カテゴリ ${longName}` });
    await expect(longRow).toBeVisible();

    await page.setViewportSize({ width: 320, height: 844 });
    await expectNoHorizontalOverflow(page);
    await expectCategorySummaryInTwoRows(longRow);
    await expectCategoryTouchTargets(longRow, longName);

    const longNameText = longRow.getByText(longName, { exact: true });
    const longNameBox = await longNameText.boundingBox();
    expect(longNameBox).not.toBeNull();
    expect(longNameBox?.height).toBeGreaterThan(30);
    await expectNoContentOverflow(longRow.locator(".category-settings-summary"));

    await page.setViewportSize({ width: 1280, height: 900 });
    await expectNoHorizontalOverflow(page);
    await expect(foodRow).toBeVisible();
    await expect(foodRow.getByRole("button", { name: "食費を編集" })).toBeVisible();
  });
});

test.describe("設定台帳のPC表示（Issue #1871・#1875）", () => {
  test("@smoke 1200px・1280px・1440pxで、未保存でも「変更を保存」「週の終わり」「未保存の変更があります」の文字が1行に収まる", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoAuthenticated(page, "/settings");

    // 1200pxは .settings-row の3列がいちばん狭くなるPC幅
    for (const width of [1200, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/settings");

      const ledger = page.getByTestId("settings-ledger");
      await expect(page.getByRole("heading", { name: "週の設定", level: 2 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "月収入", level: 2 })).toBeVisible();

      // 週の設定・月予算（E2Eユーザーはグループのオーナー）・月収入の3つ。件数を先に待ってから文字の行数を測る
      const saveButtons = ledger.getByRole("button", { name: "変更を保存" });
      await expect(saveButtons).toHaveCount(3);
      const weekEnd = ledger.getByRole("status", { name: "週の終わり" });
      await expect(weekEnd).toBeVisible();

      const expectSingleLine = async (targets: Locator[]) => {
        for (const target of targets) {
          await expect.poll(() => countTextLines(target), { timeout: 5000 }).toBe(1);
        }
      };
      await expectSingleLine([...(await saveButtons.all()), weekEnd]);
      await expectNoHorizontalOverflow(page);

      // 週の始まり・月予算・月収入を変えて未保存にする（保存はしない）
      await page.locator("#week-start-day").click();
      await page.getByRole("option", { name: "水曜日" }).click();
      await page.getByLabel("月予算", { exact: true }).fill("123456");
      await page.getByLabel("月収入", { exact: true }).fill("300000");

      const unsavedNotes = ledger.getByText("未保存の変更があります");
      await expect(unsavedNotes).toHaveCount(3);
      await expectSingleLine([
        ...(await saveButtons.all()),
        weekEnd,
        ...(await unsavedNotes.all()),
      ]);
      await expectNoHorizontalOverflow(page);
    }
  });
});

test.describe("設定の通知補足文のレイアウト（Issue #1872）", () => {
  test("@smoke LINE未連携のとき、390px・1280pxで補足文がスイッチの下から始まる", async ({
    page,
  }) => {
    await cleanupLineLink({ page });
    await page.setViewportSize({ width: 390, height: 900 });
    await gotoAuthenticated(page, "/settings");

    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/settings");

      const section = page.locator("#notifications");
      const lineSwitch = section.getByRole("switch", { name: "AIレビューのLINE通知" });
      await expect(lineSwitch).toBeDisabled();
      // has の内側の locator は label を起点に探すため、section 起点ではなく page 起点で渡す
      const switchRow = section.locator("label.MuiFormControlLabel-root").filter({
        has: page.getByRole("switch", { name: "AIレビューのLINE通知" }),
      });
      const caption = section.getByText("連携しても自動ではONになりません");
      await expect(caption).toBeVisible();

      const [rowBox, captionBox] = await Promise.all([
        switchRow.boundingBox(),
        caption.boundingBox(),
      ]);
      if (!rowBox || !captionBox) throw new Error("通知の補足文の位置を取得できませんでした");
      expect(captionBox.y).toBeGreaterThanOrEqual(rowBox.y + rowBox.height - 0.5);

      // 「個別に停止できないメール」の補足文は、見出しとの間に mt: 0.5（4px）が効く
      const heading = section.getByRole("heading", { name: "個別に停止できないメール" });
      const mandatoryCaption = section.getByText("以下のメールはアカウントやグループの管理上必須");
      const [headingBox, mandatoryBox] = await Promise.all([
        heading.boundingBox(),
        mandatoryCaption.boundingBox(),
      ]);
      if (!headingBox || !mandatoryBox)
        throw new Error("必須メールの補足文の位置を取得できませんでした");
      expect(mandatoryBox.y - (headingBox.y + headingBox.height)).toBeGreaterThanOrEqual(3.5);
      await expectNoHorizontalOverflow(page);
    }
  });
});

test.describe("入力画面PC2列のレシート入力列（Issue #1873）", () => {
  test.afterEach(async () => {
    await cleanupAiExpenseQueue();
    await cleanupTestCategories();
  });

  /** 見出しブロックから最後のブロックまでが、間の余白なく1つの枠線でつながっていることを確かめる */
  async function expectQueueColumnFrameClosed(page: Page) {
    const header = page.locator(".input-workbench--expense .input-workbench-queue-header");
    const active = page.locator(".input-workbench--expense .input-workbench-queue-active");
    await expect(header).toBeVisible();
    await expect(active).toBeVisible();
    await expect(page.locator(".input-workbench-queue-registered")).toHaveCount(0);
    await waitForStableBounds(header, active);

    const spaceLg = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.cssText = "position:absolute;visibility:hidden;height:var(--space-lg)";
      document.body.append(probe);
      const height = probe.getBoundingClientRect().height;
      probe.remove();
      return height;
    });
    expect(spaceLg).toBeGreaterThan(0);

    const headerRect = await getElementRect(header);
    const activeRect = await getElementRect(active);
    // 2列は見出しの右側に並ぶ。フォームが左列にあることも合わせて確かめる
    const formRect = await getElementRect(page.locator(".input-workbench-form"));
    expect(formRect.right).toBeLessThanOrEqual(headerRect.left + 1);
    expect(activeRect.top - headerRect.bottom).toBeLessThanOrEqual(spaceLg);
    expect(Math.abs(activeRect.top - headerRect.bottom)).toBeLessThanOrEqual(1);

    const border = await active.evaluate((element) => {
      const style = window.getComputedStyle(element);
      return {
        bottom: Number.parseFloat(style.borderBottomWidth),
        left: Number.parseFloat(style.borderLeftWidth),
        right: Number.parseFloat(style.borderRightWidth),
      };
    });
    expect(border.bottom).toBeGreaterThan(0);
    expect(border.left).toBeGreaterThan(0);
    expect(border.right).toBeGreaterThan(0);
  }

  test("@smoke シナリオR-4f: 1280pxで確認待ち0件・登録済み0件でも見出しの下に空白が出ず枠線が閉じる", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoAuthenticated(page, "/weeks/current/input");
    await cleanupAiExpenseQueue();
    await page.reload();

    await expect(page.getByText("まだ下書きはありません")).toBeVisible();
    await expectQueueColumnFrameClosed(page);
  });

  test("@smoke シナリオR-4g: 1280pxで確認待ちがあり登録済み0件でも右列の枠線が閉じる", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoAuthenticated(page, "/weeks/current/input");
    await cleanupAiExpenseQueue();
    await seedTaxReviewDraftByUser(await getCurrentClerkTokenIdentifier(page));
    await page.reload();

    await expect(page.locator(".ai-expense-queue-item").first()).toBeVisible();
    await expect(page.getByText("まだ下書きはありません")).toHaveCount(0);
    await expectQueueColumnFrameClosed(page);
  });
});
