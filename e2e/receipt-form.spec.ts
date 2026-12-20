import { test, expect, type Locator } from "@playwright/test";
import { expectMinTapTarget } from "./helpers/accessibility";
import { barClasses } from "@mui/x-charts/BarChart";
import { chartsTooltipClasses } from "@mui/x-charts/ChartsTooltip";
import { gotoAuthenticated } from "./helpers/auth";
import { expectNoHorizontalOverflow } from "./helpers/viewport";
import {
  cleanupE2eExpenseEntries,
  cleanupTestCategories,
  cleanupTestReceipts,
  resetTestWeekSession,
} from "./helpers/cleanup";
import {
  addWeeks,
  getCurrentWeekStartDate,
  getWeekStartDateForDate,
} from "./helpers/currentPeriod";
import { saveExpense } from "./helpers/expenseEntry";
import { getTodayDateStringInJapan } from "../lib/domain/common/date";
import { designTokens } from "../src/designTokens";

function hexToRgbCssColor(hexColor: string) {
  const normalizedHex = hexColor.replace("#", "");
  const red = Number.parseInt(normalizedHex.slice(0, 2), 16);
  const green = Number.parseInt(normalizedHex.slice(2, 4), 16);
  const blue = Number.parseInt(normalizedHex.slice(4, 6), 16);
  return `rgb(${red}, ${green}, ${blue})`;
}

const textSecondaryCssColor = hexToRgbCssColor(designTokens.color.text.secondary);

async function expectChartLabelsWithinBounds(graph: Locator) {
  await expect
    .poll(
      async () => {
        const graphBounds = await graph.boundingBox();
        return await graph.locator("svg text").evaluateAll((labels, bounds) => {
          if (!bounds) return ["グラフ領域を取得できません"];
          return labels.flatMap((label) => {
            const text = label.textContent?.trim();
            const rect = label.getBoundingClientRect();
            const isOutside =
              rect.left < bounds.x - 1 ||
              rect.right > bounds.x + bounds.width + 1 ||
              rect.top < bounds.y - 1 ||
              rect.bottom > bounds.y + bounds.height + 1;
            return text && isOutside ? [text] : [];
          });
        }, graphBounds);
      },
      { message: "グラフの軸ラベルが表示領域から見切れない", timeout: 5_000 },
    )
    .toEqual([]);
}

/** Snackbarの表示アニメーションが収まるまで、Web Animationsの状態をweb-firstに待つ。 */
async function expectSnackbarAnimationSettled(alert: Locator) {
  await expect(alert).toBeVisible();
  await expect
    .poll(
      async () =>
        await alert.evaluate((target) => {
          const animationTargets = [target, ...target.querySelectorAll("*")];
          return animationTargets
            .flatMap((element) => element.getAnimations())
            .filter((animation) => animation.pending || animation.playState === "running").length;
        }),
      { timeout: 2_000 },
    )
    .toBe(0);
}

/** キーボードフォーカスに輪郭が出ていることをcomputed styleで確かめる。 */
async function expectVisibleFocusOutline(locator: Locator) {
  await expect(locator).toHaveCSS("outline-style", "solid");
  await expect(locator).toHaveCSS("outline-width", "2px");
  const outlineColor = await locator.evaluate((element) => getComputedStyle(element).outlineColor);
  expect(outlineColor).not.toBe("rgba(0, 0, 0, 0)");
}

/** 要素中心の最前面がSnackbarでないことをelementFromPointで確かめる。 */
async function expectCenterNotCoveredBySnackbar(locator: Locator, label: string) {
  const probe = await locator.evaluate((target) => {
    const rect = target.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const foreground = document.elementFromPoint(x, y);
    const className = foreground?.getAttribute("class")?.trim().split(/\s+/).slice(0, 3).join(".");
    const text = foreground?.textContent?.trim().replace(/\s+/g, " ").slice(0, 80);
    return {
      x,
      y,
      inViewport: x >= 0 && x < window.innerWidth && y >= 0 && y < window.innerHeight,
      coveredBySnackbar: foreground?.closest(".MuiSnackbar-root") !== null,
      foreground: foreground
        ? `${foreground.tagName.toLowerCase()}${className ? `.${className}` : ""} ${text ?? ""}`
        : "none",
    };
  });

  expect(
    probe,
    `${label}の中心がviewport内にあり、最前面がSnackbarでないこと。foreground=${probe.foreground}`,
  ).toEqual(expect.objectContaining({ coveredBySnackbar: false, inViewport: true }));
}

// ---------------------------------------------------------------------------
// ダッシュボード・認証確認
// ---------------------------------------------------------------------------

test.describe("メイン画面の表示確認", () => {
  test("@smoke @staging シナリオ2: ログイン済みでアクセスするとダッシュボードが表示される", async ({
    page,
  }) => {
    await gotoAuthenticated(page);

    // Issue #49: ダッシュボードに変更
    await expect(page.getByRole("heading", { name: "今週のダッシュボード" })).toBeVisible();
    // summary-grid の主要カード
    await expect(page.locator(".dashboard-summary-panel").getByText("今週の支出")).toBeVisible();
  });

  test("@smoke シナリオ3: ページリロードしてもログイン状態が維持される", async ({ page }) => {
    await gotoAuthenticated(page);
    await expect(page.locator("text=今週のダッシュボード")).toBeVisible();

    await page.reload();

    await expect(page.locator("text=今週のダッシュボード")).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// 支出項目保存フロー（Issue #13 / #181）
// ---------------------------------------------------------------------------

test.describe("支出項目保存フロー（Issue #13 / #181 受け入れ確認）", () => {
  test.beforeEach(async ({ page }) => {
    // 入力フォームは /weeks/current/input にある
    await gotoAuthenticated(page, "/weeks/current/input");
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
  });

  // テスト中に作成した支出項目を Dev DB から削除してゴミを防ぐ
  test.afterEach(async () => {
    await cleanupE2eExpenseEntries();
    await cleanupTestCategories();
  });

  test("@smoke @staging シナリオ6: 保存後に支出一覧に追加される", async ({ page }) => {
    // 1件目を保存
    await saveExpense(page, "スーパー北浜", "4280");

    // 2件目を保存
    await saveExpense(page, "ドラッグストア", "1540");

    // 入力画面には保存した支出の一覧が無いため、週次サマリーで支出一覧を確認する
    await page.getByRole("link", { name: "履歴" }).click();
    await expect(page).toHaveURL(/\/weeks\/\d{4}-\d{2}-\d{2}$/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();

    // 支出一覧に追加されていることを確認（表示順は問わない）
    const receiptList = page.getByTestId("receipt-row");
    await expect(receiptList.filter({ hasText: "ドラッグストア" }).first()).toBeVisible({
      timeout: 15_000,
    });
    expect(await receiptList.count()).toBeGreaterThanOrEqual(2);
  });

  test("@smoke 保存後も入力画面に留まりフォーカスを「店舗名 / 支払先」へ移さない", async ({
    page,
  }) => {
    const shopNameInput = page.getByLabel("店舗名 / 支払先");
    const amountInput = page.getByLabel("合計金額");

    // 初期表示では自動フォーカスしない
    await expect(shopNameInput).not.toBeFocused();

    // 合計金額で Enter を押して保存しても、「店舗名 / 支払先」へフォーカスを移さない
    await shopNameInput.fill("E2Eフォーカス確認Enter");
    await amountInput.fill("500");
    await amountInput.press("Enter");
    await expect(shopNameInput).toHaveValue("", { timeout: 10_000 });
    await expect(page).toHaveURL("/weeks/current/input");
    await expect(shopNameInput).not.toBeFocused();

    // 「保存する」をクリックして保存しても、「店舗名 / 支払先」へフォーカスを移さない
    await shopNameInput.fill("E2Eフォーカス確認Click");
    await amountInput.fill("600");
    await page.getByRole("button", { name: "保存する" }).click();
    await expect(shopNameInput).toHaveValue("", { timeout: 10_000 });
    await expect(page).toHaveURL("/weeks/current/input");
    await expect(shopNameInput).not.toBeFocused();
  });
});

// ---------------------------------------------------------------------------
// 保存直後の取り消し（Issue #1730）
// ---------------------------------------------------------------------------

test.describe("[Issue #1730] 保存直後の取り消し", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAuthenticated(page, "/weeks/current/input");
    await cleanupE2eExpenseEntries({ page });
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
  });

  test.afterEach(async ({ page }) => {
    await cleanupE2eExpenseEntries({ page });
  });

  test("@smoke [Issue #1730] 保存直後に金額欄をクリックしても元に戻すと週間天気の帯が保存前に戻る", async ({
    page,
  }) => {
    const todayCell = page
      .getByRole("list", { name: "今週の記録" })
      .locator('li[aria-current="date"]');
    await expect(todayCell).toContainText("—", { timeout: 15_000 });

    const shopName = `E2E取消_${Date.now()}`;
    await saveExpense(page, shopName, "1280");

    const alert = page.getByRole("alert").filter({ hasText: `${shopName} 1,280円を保存しました` });
    await expect(alert).toBeVisible();
    await expect(todayCell).toContainText("1件", { timeout: 15_000 });
    await expect(todayCell).toContainText("1,280円");

    await page.getByLabel("合計金額").click();
    await expectSnackbarAnimationSettled(alert);
    const undoButton = alert.getByRole("button", { name: "元に戻す" });
    await expect(undoButton).toBeVisible();
    await expect(undoButton).toBeEnabled();
    await undoButton.click();

    await expect(todayCell).toContainText("—", { timeout: 15_000 });
    await expect(todayCell).not.toContainText("1件");
  });

  test("@smoke [Issue #1730] 成功Snackbarは保存ボタンと下部ナビを覆わない", async ({ page }) => {
    const shopName = `E2E通知位置_${Date.now()}`;
    await saveExpense(page, shopName, "1280");

    const alert = page.getByRole("alert").filter({ hasText: `${shopName} 1,280円を保存しました` });
    await expectSnackbarAnimationSettled(alert);

    for (const viewport of [
      { width: 1280, height: 900 },
      { width: 900, height: 900 },
      { width: 390, height: 844 },
      { width: 320, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(alert).toBeVisible({ timeout: 1_000 });
      const saveButton = page.getByRole("button", { name: "保存する" });
      await saveButton.scrollIntoViewIfNeeded();
      await expectCenterNotCoveredBySnackbar(saveButton, `保存する（${viewport.width}px）`);
      if (viewport.width === 900) {
        await expect(page.getByRole("button", { name: "サイドバーを閉じる" })).toBeVisible();
      }

      const bottomNavigation = page.getByRole("navigation", { name: "ボトムナビゲーション" });
      if (viewport.width < 900) {
        await expect(bottomNavigation).toBeVisible();
        const navItems = bottomNavigation.getByRole("link");
        const navItemList = await navItems.all();
        expect(navItemList.length, "下部ナビ項目が存在すること").toBeGreaterThan(0);
        for (const [index, item] of navItemList.entries()) {
          await expectCenterNotCoveredBySnackbar(
            item,
            `下部ナビ${index + 1}件目（${viewport.width}px）`,
          );
        }
      } else {
        await expect(bottomNavigation).toBeHidden();
      }
    }
  });
});

// ---------------------------------------------------------------------------
// カテゴリ管理（Issue #17）
// ---------------------------------------------------------------------------

test.describe("[Issue #17] カテゴリ管理の反映確認（P1 / regression）", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAuthenticated(page, "/weeks/current/input");
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
  });

  test.afterEach(async () => {
    await cleanupE2eExpenseEntries();
    await cleanupTestCategories();
  });

  test("@smoke シナリオ16: 追加・編集・無効化が入力候補と既存表示に反映される", async ({
    page,
  }) => {
    const stamp = Date.now();
    const categoryName = `E2Eカテゴリ-${stamp}`;
    const updatedCategoryName = `${categoryName}-更新`;
    const shopName = `E2Eカテゴリ店舗-${stamp}`;

    // カテゴリ設定は BottomNav「設定」タブ → /settings へ遷移
    // SettingsPage には CategorySettingsPanel が含まれている
    await page.getByRole("link", { name: "設定" }).click();
    await expect(page).toHaveURL("/settings");
    await expect(page.getByRole("heading", { name: "カテゴリ", level: 2 })).toBeVisible();
    await expect(page.getByRole("listitem", { name: "カテゴリ 食費" })).toBeVisible();

    await page.getByRole("button", { name: "カテゴリを追加" }).click();
    await page.locator('input[name="newCategoryColor"]').fill("#2563eb");
    const newCategoryNameInput = page.locator('input[name="newCategoryName"]');
    await newCategoryNameInput.click();
    await newCategoryNameInput.pressSequentially(categoryName);
    await expect(newCategoryNameInput).toHaveValue(categoryName);
    await page.getByRole("button", { name: "追加する" }).click();
    await expect(page.getByRole("listitem", { name: `カテゴリ ${categoryName}` })).toBeVisible();

    await page.getByRole("button", { name: `${categoryName}を編集` }).click();
    const editCategoryNameInput = page.locator('input[name="editCategoryName"]');
    await editCategoryNameInput.clear();
    await editCategoryNameInput.pressSequentially(updatedCategoryName);
    await page.locator('input[name="editCategoryColor"]').fill("#0f766e");
    await page
      .getByRole("listitem", { name: `カテゴリ ${categoryName}` })
      .getByRole("button", { name: "変更を保存" })
      .click();
    await expect(
      page.getByRole("listitem", { name: `カテゴリ ${updatedCategoryName}` }),
    ).toBeVisible();

    // 入力画面に戻る
    await page.getByRole("link", { name: "入力", exact: true }).click();
    await expect(page).toHaveURL("/weeks/current/input");
    const updatedCategoryOption = page
      .locator('[role="listbox"][aria-label="カテゴリ候補"] [role="option"]')
      .filter({ hasText: updatedCategoryName });
    await expect(updatedCategoryOption).toBeVisible();

    // Issue #181: ExpenseEntryForm セレクターに変更して支出項目を保存
    await updatedCategoryOption.click();
    await page.getByLabel("店舗名 / 支払先").fill(shopName);
    await page.getByLabel("合計金額").fill("1000");
    await page.getByRole("button", { name: "保存する" }).click();
    await expect(page.getByLabel("店舗名 / 支払先")).toHaveValue("", { timeout: 10_000 });

    // 無効化（設定画面に戻る）
    // SettingsPage には CategorySettingsPanel が含まれている
    await page.getByRole("link", { name: "設定" }).click();
    await expect(page).toHaveURL("/settings");
    await page.getByRole("button", { name: `${updatedCategoryName}を編集` }).click();
    await page.getByRole("button", { name: `${updatedCategoryName}を無効化` }).click();
    // 確認ダイアログで影響を確認してから無効化を確定する
    const deactivateDialog = page.getByRole("dialog");
    await expect(deactivateDialog).toBeVisible();
    await expect(deactivateDialog).toContainText("過去の家計記録や集計には影響しません");
    await deactivateDialog.getByRole("button", { name: "無効化する" }).click();
    // 無効化後: 有効化ボタンに切り替わること（設定画面では無効カテゴリも表示される）
    await expect(page.getByRole("button", { name: `${updatedCategoryName}を有効化` })).toBeVisible({
      timeout: 15_000,
    });

    // 入力画面でカテゴリ候補から消えていることを確認
    await page.getByRole("link", { name: "入力", exact: true }).click();
    await expect(page).toHaveURL("/weeks/current/input");
    await expect(updatedCategoryOption).not.toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// 保存後のリアルタイム更新確認（Issue #14）— PC幅で週次サマリーを確認
// ---------------------------------------------------------------------------

test.describe("[Issue #14] 保存後のリアルタイム更新確認（P0 / 完了条件）", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test.beforeEach(async ({ page }) => {
    await gotoAuthenticated(page, "/weeks/current/input");
    await cleanupE2eExpenseEntries({ page });
    await resetTestWeekSession(getCurrentWeekStartDate(), { page });
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
    // expenseEntries の cleanup が反映されるまで待機
    await expect(page.getByTestId("receipt-row")).toHaveCount(0, { timeout: 15_000 });
  });

  // テスト中に作成したレシートを Dev DB から削除してゴミを防ぐ
  test.afterEach(async ({ page }) => {
    await cleanupE2eExpenseEntries({ page });
    await cleanupTestCategories({ page });
  });

  test("@smoke [Issue #14/#15] 保存した支出が週次サマリーに店名・金額・件数で反映される", async ({
    page,
  }) => {
    const shopName = `QAサマリー反映_${Date.now()}`;

    await saveExpense(page, shopName, "1234");
    await expect(
      page.getByRole("alert").filter({ hasText: `${shopName} 1,234円を保存しました` }),
    ).toBeVisible();

    await page.getByRole("link", { name: "履歴" }).click();
    await expect(page).toHaveURL(/\/weeks\/\d{4}-\d{2}-\d{2}$/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "カテゴリ別" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "支出一覧" })).toBeVisible();
    const receiptRows = page.getByTestId("receipt-row");
    const savedRow = receiptRows.filter({ hasText: shopName });
    await expect(savedRow).toHaveCount(1, { timeout: 15_000 });
    await expect(savedRow.first()).toContainText("1,234円");
    // beforeEach で支出を空にしているため、今週の行は保存した1件だけ
    await expect(receiptRows).toHaveCount(1);
  });

  test("@smoke [Issue #359] 40文字超の1行メモも折り返し時は展開と折りたたみを切り替えられる", async ({
    page,
  }) => {
    const shopName = `QAメモ359wrap_${Date.now()}`;
    const wrappedMemo = "メモ確認用の長文テスト。".repeat(20);

    await saveExpense(page, shopName, "1600", { memo: wrappedMemo });

    await page.getByRole("link", { name: "履歴" }).click();
    await expect(page).toHaveURL(/\/weeks\/\d{4}-\d{2}-\d{2}$/, { timeout: 10_000 });

    const receiptRow = page.getByTestId("receipt-row").filter({ hasText: shopName }).first();
    const toggle = receiptRow.getByTestId("memo-expand-toggle");

    await expect(receiptRow).toBeVisible({ timeout: 15_000 });
    await expect(toggle).toBeVisible({ timeout: 15_000 });
    await expect(toggle).toHaveText("もっと見る");

    await toggle.click();
    await expect(toggle).toHaveText("閉じる");
    await toggle.click();
    await expect(toggle).toHaveText("もっと見る");
    await toggle.click();
    await expect(toggle).toHaveText("閉じる");
    await toggle.click();
    await expect(toggle).toHaveText("もっと見る");
  });
});

// ---------------------------------------------------------------------------
// 週次サマリーページ（Issue #15）— /weeks/YYYY-MM-DD に直接遷移
// ---------------------------------------------------------------------------

test.describe("週次サマリーパネル（Issue #15 受け入れ確認）", () => {
  test.afterEach(async () => {
    await cleanupE2eExpenseEntries();
  });

  test("@smoke [Issue #371] 週次サマリーがPC表形式とSP縦積み表示に切り替わる", async ({ page }) => {
    const targetDate = getTodayDateStringInJapan();
    const targetWeekStartDate = getWeekStartDateForDate(targetDate);
    const shopName = `QA週次サマリー371_${Date.now()}`;
    const memo = ["週末のまとめ買い", "牛乳とパン", "特売品を含む"].join("\n");

    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoAuthenticated(page, "/weeks/current/input");
    await saveExpense(page, shopName, "5280", { date: targetDate, memo });

    await page.goto(`/weeks/${targetWeekStartDate}`);
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();
    await expect(page.getByText("合計支出")).toBeVisible();
    await expect(page.getByText("前週差")).toBeVisible();
    await expect(page.getByText("直前2週平均との増減率")).toHaveCount(0); // e2e-copy-drift: allow

    const band = page.getByRole("list", { name: "今週の記録" });
    const targetDayButton = band.locator(`[data-date="${targetDate}"]`);
    await expect(band).toBeVisible();
    await expect(band.getByRole("listitem")).toHaveCount(7);
    await expect(targetDayButton).toBeEnabled();
    await expect(targetDayButton).toContainText(/件/);
    await expect(targetDayButton).toContainText(/円/);
    const [bandBounds, metricsBounds] = await Promise.all([
      band.boundingBox(),
      page.getByTestId("weekly-summary-metrics").boundingBox(),
    ]);
    expect(bandBounds?.y ?? 0).toBeLessThan(metricsBounds?.y ?? 0);
    await expectMinTapTarget(targetDayButton);

    const analysisGrid = page.locator(".weekly-summary-analysis-grid");
    const chartPanel = analysisGrid.locator(".weekly-trend-panel").first();
    const categoryPanel = analysisGrid.getByTestId("weekly-category-breakdown");
    await expect(chartPanel).toBeVisible();
    await expect(categoryPanel).toBeVisible();
    await expect(page.getByTestId("weekly-summary-metrics")).toHaveCSS("border-top-width", "0px");
    await expect(chartPanel).toHaveCSS("border-top-width", "1px");
    const [chartBounds, categoryBounds] = await Promise.all([
      chartPanel.boundingBox(),
      categoryPanel.boundingBox(),
    ]);
    expect(Math.abs((chartBounds?.y ?? 0) - (categoryBounds?.y ?? 0))).toBeLessThan(2);
    expect(chartBounds?.x ?? 0).toBeLessThan(categoryBounds?.x ?? 0);

    const expenseHeader = page
      .getByRole("table", { name: "週次サマリーの支出一覧" })
      .locator(".receipt-list-header");
    for (const label of ["日付", "店名・内訳", "金額（円）", "操作"]) {
      await expect(expenseHeader.getByText(label)).toBeVisible();
    }
    await expect(expenseHeader.getByText("カテゴリ")).toHaveCount(0);
    await expect(expenseHeader.getByText("メモ")).toHaveCount(0);
    await expect(expenseHeader.getByText("日付")).toHaveCSS("color", textSecondaryCssColor);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.locator(".receipt-list-header")).toBeHidden();
      const firstCategoryItem = categoryPanel.getByRole("listitem").first();
      await expect(firstCategoryItem).toBeVisible();
      await expect(firstCategoryItem).toContainText(/\d+件/);
      await expect(firstCategoryItem).toContainText(/\(\d+%\)/);
      await expectNoHorizontalOverflow(page);
      await expect(band).toBeVisible();
      await expect(targetDayButton).toContainText(/件/);
      await expect(targetDayButton).not.toContainText(/円/);
      await expectMinTapTarget(targetDayButton);

      const mobileChartBounds = await chartPanel.boundingBox();
      const mobileCategoryBounds = await categoryPanel.boundingBox();
      expect(mobileChartBounds?.y ?? 0).toBeLessThan(mobileCategoryBounds?.y ?? 0);
    }

    const receiptRow = page.getByTestId("receipt-row").filter({ hasText: shopName });
    await expect(receiptRow).toBeVisible();
    await expect(receiptRow.getByText("5,280円")).toBeVisible();
    const editButton = receiptRow.getByRole("button", { name: new RegExp(`${shopName}.*を編集`) });
    // 削除と複写は「その他の操作」メニューに入れた（Issue #1602）
    const moreButton = receiptRow.getByRole("button", {
      name: new RegExp(`${shopName}.*のその他の操作`),
    });
    for (const button of [editButton, moreButton]) {
      await expectMinTapTarget(button);
    }
    await expect(receiptRow.getByRole("button", { name: "もっと見る", exact: true })).toBeVisible();
  });

  test("@smoke [Issue #45] 週次サマリーを前後週ナビゲーションで切り替えられる", async ({
    page,
  }) => {
    const currentWeekStartDate = getCurrentWeekStartDate();
    const previousWeekStartDate = addWeeks(currentWeekStartDate, -1);

    await gotoAuthenticated(page, `/weeks/${currentWeekStartDate}`);
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible({
      timeout: 15_000,
    });
    // getFourWeeksSummary クエリロード完了を待機（グラフかプレースホルダーのどちらかが出るまで）
    await expect(
      page
        .getByRole("img", { name: "週別支出推移グラフ" })
        .or(page.getByText("週別の支出データがあると表示されます")),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "次の週へ" })).toBeDisabled();

    await page.getByRole("button", { name: "前の週へ" }).click();

    await expect(page).toHaveURL(new RegExp(`/weeks/${previousWeekStartDate}$`));
    await expect(page.getByRole("button", { name: "次の週へ" })).toBeEnabled();
    await expect(page.getByRole("heading", { name: "週次振り返り" })).toHaveCount(0);
  });
});

// ---------------------------------------------------------------------------
// 週別支出推移グラフ（Issue #47, #232）
// ---------------------------------------------------------------------------

test.describe("週別支出推移グラフ（Issue #47, #232）", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test.afterEach(async ({ page }) => {
    await cleanupE2eExpenseEntries({ page });
    await cleanupTestCategories({ page });
    await resetTestWeekSession(getCurrentWeekStartDate(), { page });
  });

  test("@smoke [Issue #1889] ダッシュボードの帯の下に今週の概況1行が表示される", async ({
    page,
  }) => {
    // 概況文で前週との比較を確認できるよう、前週分を保存しておく
    await gotoAuthenticated(page, "/weeks/current/input");
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "前の週へ" }).click();
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
    await saveExpense(page, "前週比較用ストア", "7000");

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "今週のダッシュボード" })).toBeVisible();

    const band = page.getByRole("list", { name: "今週の記録" });
    const overview = page.getByTestId("dashboard-week-overview");
    await expect(band).toBeVisible();
    await expect(overview).toBeVisible({ timeout: 15_000 });
    await expect(overview).toHaveText("先週より 7,000円 少なめ");

    const bandBox = await band.boundingBox();
    const overviewBox = await overview.boundingBox();
    expect(bandBox).not.toBeNull();
    expect(overviewBox).not.toBeNull();
    expect(bandBox!.y).toBeLessThan(overviewBox!.y);

    await expect(page.getByRole("img", { name: /^前週との比較グラフ/ })).toHaveCount(0); // e2e-copy-drift: allow
    await expect(page.getByRole("img", { name: "週別支出推移グラフ" })).not.toBeVisible();
  });

  test("@smoke [Issue #232] 週別棒グラフに対象週の要約とTooltipが表示される", async ({ page }) => {
    // グラフ描画に必要な支出を今週分として保存する
    await gotoAuthenticated(page, "/weeks/current/input");
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
    await cleanupE2eExpenseEntries({ page });
    await saveExpense(page, "週別推移用スーパー", "3000", { categoryName: "食費" });
    await saveExpense(page, "週別推移用薬局", "1200", { categoryName: "日用品" });

    const weekStartDate = getCurrentWeekStartDate();
    await page.goto(`/weeks/${weekStartDate}`);
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();

    const graph = page.getByRole("img", { name: "週別支出推移グラフ" });
    await expect(graph).toBeVisible({ timeout: 20_000 });
    // クリックで項目にフォーカスが当たると読み上げ用の非表示要素にも同じ文言が入るため、
    // Tooltipのポップアップ内に限定して検証する
    const tooltip = page.locator(`.${chartsTooltipClasses.paper}`);
    const expectWeeklyTooltip = async () => {
      await expect(tooltip.locator("caption")).toHaveText(/^\d+\/\d+〜\d+\/\d+｜支出合計 4,200円$/);
      for (const [category, amount] of [
        ["食費", "3,000円"],
        ["日用品", "1,200円"],
      ]) {
        const row = tooltip
          .getByRole("row")
          .filter({ has: page.getByText(category, { exact: true }) });
        await expect(row.getByRole("cell")).toHaveText(amount);
      }
    };

    // データがある場合はグラフだけでなく上部の指標も読める
    await expect(page.getByText("合計支出")).toBeVisible();
    await expect(page.getByText("前週差")).toBeVisible();
    await expect(page.getByText("直前2週平均との増減率")).toHaveCount(0); // e2e-copy-drift: allow
    await expectChartLabelsWithinBounds(graph);
    const bar = graph.locator(`.${barClasses.element}`).last();
    await expect(bar).toBeVisible();
    await bar.hover();
    await expectWeeklyTooltip();

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileBar = graph.locator(`.${barClasses.element}`).last();
    await expect(mobileBar).toBeVisible();
    await expectChartLabelsWithinBounds(graph);
    await mobileBar.click();
    await expectWeeklyTooltip();
  });
});

// ---------------------------------------------------------------------------
// 入力画面リニューアル（Issue #77）
// ---------------------------------------------------------------------------

test.describe("入力画面リニューアル（Issue #77 受け入れ確認）", () => {
  test.beforeEach(async ({ page }) => {
    await cleanupTestReceipts();
    await gotoAuthenticated(page, "/weeks/current/input");
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
  });

  test.afterEach(async ({ page }) => {
    await cleanupE2eExpenseEntries({ page });
  });

  // バリデーションと編集導線はviewport非依存のDOM挙動なので下位層テストで担保し、
  // E2Eでは横方向オーバーフローが実害になるSP幅だけで確認する（#1159）。
  test("@smoke [SSoT #1055] 収入の入力・上限エラー・履歴編集が一致する（390px）", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("tab", { name: "収入" }).click();
    const amount = page.getByLabel("金額", { exact: true });
    const title = page.getByLabel("収入の内容・メモ");
    const saveButton = page.getByRole("button", { name: "保存する" });
    const incomeTitle = `給与_${Date.now()}`.padEnd(100, "給");
    await amount.fill("-320,000");
    await expect(amount).toHaveValue("320,000");
    await title.fill(`${incomeTitle}超`);
    await saveButton.click();
    await expect(title).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("内容は 100 文字以内です")).toBeVisible();
    await amount.fill("10000000");
    await title.fill(incomeTitle);
    await saveButton.click();
    await expect(amount).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("金額は 9,999,999 円以下です")).toBeVisible();
    await expect(title).toHaveAttribute("aria-invalid", "false");
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: testInfo.outputPath("income-limit-error.png"),
      fullPage: true,
    });

    await amount.fill("9999999");
    await amount.press("Tab");
    await expect(title).toBeFocused();
    const selectedDateOption = page
      .getByRole("listbox", { name: "週内の日付候補" })
      .locator('[aria-selected="true"]');
    await title.press("Tab");
    await expect(selectedDateOption).toBeFocused();
    await selectedDateOption.press("Tab");
    await expect(saveButton).toBeFocused();
    await saveButton.press("Enter");
    await expect(page.getByRole("alert").filter({ hasText: "収入を保存しました" })).toBeVisible();
    await expect(amount).toHaveValue("");
    await expect(title).toHaveValue("");

    await page.goto(`/weeks/${getCurrentWeekStartDate()}`);
    const row = page.getByTestId("receipt-row").filter({ hasText: incomeTitle });
    await expect(row).toContainText("9,999,999円");
    await row.getByRole("button", { name: /を編集$/ }).click();
    const dialog = page.getByRole("dialog");
    const editAmount = dialog.getByLabel("金額", { exact: true });
    await editAmount.fill("10000000");
    await dialog.getByRole("button", { name: "保存", exact: true }).click();
    await expect(editAmount).toHaveAttribute("aria-invalid", "true");
    await expect(dialog.getByText("金額は 9,999,999 円以下です")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await editAmount.fill("9999998");
    await dialog.getByRole("button", { name: "保存", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(row).toContainText("9,999,998円");
  });

  test("@smoke [Issue #378/#395] 収入保存後にダッシュボードと週次サマリーへ反映される", async ({
    page,
  }) => {
    await cleanupE2eExpenseEntries({ page });
    const incomeAmount = 77_777;
    const incomeTitle = `E2E収入_${Date.now()}`;
    const weekStartDate = getCurrentWeekStartDate();

    await page.getByRole("tab", { name: "収入" }).click();
    await page.getByLabel("金額").fill(String(incomeAmount));
    await page.getByLabel("収入の内容・メモ").fill(incomeTitle);
    await page.getByRole("button", { name: "保存する" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "収入を保存しました" })).toBeVisible();

    await page.goto("/");
    await expect(page.locator(".dashboard-summary-panel").getByText("今週の収入")).toBeVisible();
    await expect
      .poll(
        async () => {
          const block = page.locator(".dashboard-summary-metric").filter({ hasText: "今週の収入" });
          const text = await block.textContent();
          return Number(text?.replace(/[^\d]/g, "") ?? 0);
        },
        { timeout: 15_000 },
      )
      .toBe(incomeAmount);

    await page.goto(`/weeks/${weekStartDate}`);
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();
    await expect(page.getByText(incomeTitle)).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(
        async () => {
          const text = await page.getByLabel("合計収入").textContent();
          return Number(text?.replace(/[^\d]/g, "") ?? 0);
        },
        { timeout: 15_000 },
      )
      .toBe(incomeAmount);
    await expect(page.getByRole("heading", { name: /収入一覧/ })).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// 入力画面の週間天気帯（Issue #1769）
// ---------------------------------------------------------------------------

function formatMonthDayLabel(isoDate: string): string {
  const [month, day] = isoDate.split("-").slice(1).map(Number);
  return `${month}/${day}`;
}

test.describe("入力画面の週間天気帯（Issue #1769 受け入れ確認）", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAuthenticated(page, "/weeks/current/input");
    await cleanupE2eExpenseEntries({ page });
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
  });

  test.afterEach(async ({ page }) => {
    await cleanupE2eExpenseEntries({ page });
  });

  test("@smoke [Issue #1769] 今日を入力対象に示し、保存でそのマスが埋まり次の編集で目印が外れる", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });

    const band = page.getByRole("list", { name: "今週の記録" });
    await expect(band).toBeVisible();
    await expect(band.getByRole("listitem")).toHaveCount(7);

    const inputTargetCells = band.getByRole("listitem").filter({ hasText: "入力" });
    await expect(inputTargetCells).toHaveCount(1);
    const todayCell = band.locator('li[aria-current="date"]');
    await expect(todayCell).toHaveCount(1);
    await expect(todayCell).toContainText("今日");
    await expect(todayCell).toContainText("入力");

    const shopName = `E2E週間天気_${Date.now()}`;
    await saveExpense(page, shopName, "1280");

    await expect(todayCell).toContainText("1件", { timeout: 15_000 });
    await expect(todayCell).toContainText("1,280円");
    await expect(todayCell).toContainText("✓ 保存");

    await page.getByLabel("合計金額").fill("100");
    await expect(todayCell).not.toContainText("✓ 保存");
    await expect(todayCell).toContainText("1件");

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(todayCell).toContainText("1件");
    await expect(todayCell).not.toContainText("1,280円");
  });

  test("@smoke [Issue #1769] 支出フォームの主な入力と日付・カテゴリをキーボードで移動できる", async ({
    page,
  }) => {
    const amount = page.getByLabel("合計金額");
    const categoryList = page.getByRole("listbox", { name: "カテゴリ候補" });
    const categoryOptions = categoryList.getByRole("option");
    const dayList = page.getByRole("listbox", { name: "週内の日付候補" });
    const dayOptions = dayList.getByRole("option");

    await amount.focus();
    await amount.press("Tab");
    await expect(categoryOptions.first()).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(categoryOptions.nth(1)).toBeFocused();
    await expect(categoryOptions.nth(1)).toHaveAttribute("aria-selected", "true");
    await expectVisibleFocusOutline(categoryOptions.nth(1));

    await page.keyboard.press("Tab");
    await expect(page.getByLabel("店舗名 / 支払先")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("メモ")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dayList.locator('[aria-selected="true"]')).toBeFocused();

    await page.keyboard.press("End");
    await expect(dayOptions.last()).toBeFocused();
    await expect(dayOptions.last()).toHaveAttribute("aria-selected", "true");
    await expectVisibleFocusOutline(dayOptions.last());

    await page.keyboard.press("Tab");
    const favoriteButton = page.getByRole("button", { name: "お気に入りから入力" });
    await expect(favoriteButton).toBeFocused();
    await expectVisibleFocusOutline(favoriteButton);
  });

  test("@smoke [Issue #1769] 週ナビゲーションで帯と入力対象が表示週へ切り替わる", async ({
    page,
  }) => {
    const band = page.getByRole("list", { name: "今週の記録" });
    const firstCell = band.getByRole("listitem").first();
    const currentWeekStartDate = getCurrentWeekStartDate();
    const previousWeekStartDate = addWeeks(currentWeekStartDate, -1);
    const currentStartLabel = formatMonthDayLabel(currentWeekStartDate);
    const previousStartLabel = formatMonthDayLabel(previousWeekStartDate);

    await expect(firstCell).toContainText(currentStartLabel);
    await page.getByRole("button", { name: "前の週へ" }).click();

    await expect(firstCell).toContainText(previousStartLabel, { timeout: 15_000 });
    await expect(firstCell).toContainText("入力");
    await expect(band.locator('li[aria-current="date"]')).toHaveCount(0);

    await page.getByRole("button", { name: "次の週へ" }).click();
    await expect(firstCell).toContainText(currentStartLabel, { timeout: 15_000 });
    const todayCell = band.locator('li[aria-current="date"]');
    await expect(todayCell).toHaveCount(1);
    await expect(todayCell).toContainText("入力");
  });
});

// ---------------------------------------------------------------------------
// 複数カテゴリ別支出項目入力フロー（Issue #102 受け入れ確認）
// ---------------------------------------------------------------------------

/**
 * Issue #102 M18 受け入れ確認 E2E テスト
 *
 * M18 の子 Issue (#176, #177, #178, #179, #180, #181, #173, #175) が全て完了したことを受け、
 * 「入力元からカテゴリ別支出項目を作成・集計できること」を E2E で確認する。
 *
 * QA P0 要件:
 *   - 1つの入力元から複数のカテゴリ別支出項目を作成できる
 *   - 入力元合計と支出項目合計の差額を確認できる
 *   - 複数カテゴリ別支出がカテゴリ別集計と支出一覧に反映される
 *
 * 実装: src/features/expense-entry/hooks/useExpenseEntryForm.ts (isMultiMode, difference)
 *       src/features/expense-entry/components/ExpenseEntryForm.tsx (ExpenseItemRow, DifferenceDisplay)
 *       convex/expenseEntries.ts (createExpenseEntries)
 */
test.describe("複数カテゴリ別支出項目入力フロー（Issue #102 受け入れ確認）", () => {
  test.beforeEach(async ({ page }) => {
    await gotoAuthenticated(page, "/weeks/current/input");
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
  });

  test.afterEach(async () => {
    await cleanupE2eExpenseEntries();
  });

  test("@smoke [Issue #102] 複数カテゴリ別支出がカテゴリ別集計と支出一覧に反映される", async ({
    page,
  }) => {
    // 複数項目で保存
    await page.getByLabel("店舗名 / 支払先").fill("テストスーパー");
    await page.getByLabel("合計金額").fill("5000");
    await page.getByRole("button", { name: "カテゴリ別の内訳を追加" }).click();

    const item0 = page.getByTestId("expense-item-0");
    await item0.getByLabel("内容").clear();
    await item0.getByLabel("内容").fill("食料品");
    await item0.getByLabel("金額").fill("3000");
    await item0.getByRole("option", { name: "食費" }).click();

    await page.getByRole("button", { name: "項目を追加" }).click();

    const item1 = page.getByTestId("expense-item-1");
    await item1.getByLabel("内容").fill("日用品");
    await item1.getByLabel("金額").fill("2000");
    await item1.getByRole("option", { name: "日用品" }).click();

    await page.getByRole("button", { name: "保存する" }).click();

    // 保存完了（フォームリセット）を待機
    await expect(page.getByLabel("店舗名 / 支払先")).toHaveValue("", { timeout: 15_000 });

    // 週次サマリーへ移動
    await page.getByRole("link", { name: "履歴" }).click();
    await expect(page).toHaveURL(/\/weeks\/\d{4}-\d{2}-\d{2}$/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();

    // カテゴリ別集計: 共有カードの項目ごとに金額・割合・件数が完全一致する（toContainText だと 13,000円・11件 などに部分一致してしまう）
    const breakdown = page.getByTestId("weekly-category-breakdown");
    const foodCategoryItem = breakdown.getByRole("listitem").filter({ hasText: "食費" });
    const dailyCategoryItem = breakdown.getByRole("listitem").filter({ hasText: "日用品" });
    await expect(foodCategoryItem.getByText("3,000円 (60%)", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(foodCategoryItem.getByText("1件", { exact: true })).toBeVisible();
    await expect(foodCategoryItem.getByRole("progressbar", { name: "食費の割合" })).toHaveAttribute(
      "aria-valuenow",
      "60",
    );
    await expect(dailyCategoryItem.getByText("2,000円 (40%)", { exact: true })).toBeVisible();
    await expect(dailyCategoryItem.getByText("1件", { exact: true })).toBeVisible();
    await expect(
      dailyCategoryItem.getByRole("progressbar", { name: "日用品の割合" }),
    ).toHaveAttribute("aria-valuenow", "40");

    // 支出一覧: 各項目行が項目名とカテゴリ名を表示する
    const receiptGroup = page.getByTestId("receipt-group").filter({ hasText: "テストスーパー" });
    await expect(receiptGroup).toHaveCount(1, { timeout: 15_000 });
    await expect(receiptGroup.getByText("内訳: 食料品、日用品")).toHaveCount(0);
    const receiptRows = receiptGroup.getByTestId("receipt-row");
    await expect(receiptRows).toHaveCount(2);
    const foodRow = receiptRows.filter({ hasText: "食料品" });
    await expect(foodRow).toHaveCount(1);
    await expect(foodRow.getByRole("group")).toHaveText("食費");
    const dailyRow = receiptRows.filter({ hasText: "日用品" });
    await expect(dailyRow).toHaveCount(1);
    await expect(dailyRow.getByRole("group")).toHaveText("日用品");
  });
});
