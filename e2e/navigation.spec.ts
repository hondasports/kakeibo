import { test, expect, type Locator } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/auth";
import { cleanupE2eExpenseEntries } from "./helpers/cleanup";
import { getCurrentMonth, getCurrentWeekStartDate } from "./helpers/currentPeriod";
import { saveExpense } from "./helpers/expenseEntry";
import {
  expectNoContentOverflow,
  expectNoHorizontalOverflow,
  expectNoOverlapWithin,
} from "./helpers/viewport";

const historyLinkLabels = ["週次サマリー", "月次サマリー", "履歴検索"] as const;

async function measureHistoryLinkBoxes(historyMenu: Locator) {
  return Promise.all(
    historyLinkLabels.map((label) => historyMenu.getByRole("link", { name: label }).boundingBox()),
  );
}

async function expectHistoryLinksInSingleRow(
  historyMenu: Locator,
  viewportWidth: number,
  { expectEqualWidths }: { expectEqualWidths: boolean },
) {
  await expect
    .poll(
      async () => {
        const boxes = await measureHistoryLinkBoxes(historyMenu);
        if (boxes.some((box) => box === null)) return false;

        const [first, second, third] = boxes;
        if (!first || !second || !third) return false;

        const sameRow = [second, third].every((box) => Math.abs(box.y - first.y) <= 1);
        const ordered = first.x < second.x && second.x < third.x;
        const withinViewport = first.x >= -1 && third.x + third.width <= viewportWidth + 1;
        const widths = boxes.map((box) => box?.width ?? 0);
        const equalWidths = Math.max(...widths) - Math.min(...widths) <= 1.5;

        return sameRow && ordered && withinViewport && (!expectEqualWidths || equalWidths);
      },
      { timeout: 5000 },
    )
    .toBe(true);
}

test.describe("ナビゲーション（Issue #49）", () => {
  test("@smoke @navigation シナリオN-1.1: SP幅でBottomNavigationの非選択項目と選択状態が視認できる", async ({
    page,
  }) => {
    await gotoAuthenticated(page);
    await page.setViewportSize({ width: 390, height: 844 });

    const bottomNav = page.getByRole("navigation", { name: "ボトムナビゲーション" });
    await expect(bottomNav).toBeVisible();
    await expect(bottomNav).toHaveCSS("box-shadow", "none");

    for (const label of ["入力", "履歴", "使い方", "設定"]) {
      const item = bottomNav.getByRole("link", { name: label, exact: true });
      await expect(item).toBeVisible();
      await expect(item.locator("svg")).toBeVisible();

      const colors = await item.evaluate((element) => {
        const labelElement = element.querySelector(".MuiBottomNavigationAction-label");
        const iconElement = element.querySelector("svg");
        const navElement = element.closest("nav");
        return {
          label: labelElement ? getComputedStyle(labelElement).color : "",
          icon: iconElement ? getComputedStyle(iconElement).color : "",
          background: navElement ? getComputedStyle(navElement).backgroundColor : "",
        };
      });

      expect(colors.label).not.toBe(colors.background);
      expect(colors.icon).not.toBe(colors.background);
    }

    const selectedItem = bottomNav.getByRole("link", { name: "ホーム", exact: true });
    await expect(selectedItem).toHaveAttribute("aria-current", "page");
    await expect(selectedItem.locator(".app-bottom-nav-current-indicator")).toBeVisible();

    const selectedStyles = await selectedItem.evaluate((element) => {
      const labelElement = element.querySelector(".MuiBottomNavigationAction-label");
      const indicator = element.querySelector(".app-bottom-nav-current-indicator");
      return {
        fontWeight: labelElement ? getComputedStyle(labelElement).fontWeight : "0",
        indicatorHeight: indicator?.getBoundingClientRect().height ?? 0,
        indicatorWidth: indicator?.getBoundingClientRect().width ?? 0,
      };
    });
    expect(Number.parseInt(selectedStyles.fontWeight, 10)).toBeGreaterThanOrEqual(800);
    expect(selectedStyles.indicatorWidth).toBeGreaterThan(0);
    expect(selectedStyles.indicatorHeight).toBeGreaterThanOrEqual(3);

    const navMetrics = await bottomNav.evaluate((element) => {
      const inner = element.querySelector(".MuiBottomNavigation-root");
      const tokenValue = getComputedStyle(document.documentElement)
        .getPropertyValue("--size-bottom-nav-height")
        .trim();
      return {
        innerHeight: inner?.getBoundingClientRect().height ?? 0,
        outerHeight: element.getBoundingClientRect().height,
        safeAreaPadding: Number.parseFloat(getComputedStyle(element).paddingBottom),
        tokenHeight: Number.parseFloat(tokenValue),
      };
    });
    expect(Math.abs(navMetrics.innerHeight - navMetrics.tokenHeight)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(navMetrics.outerHeight - navMetrics.safeAreaPadding - navMetrics.tokenHeight),
    ).toBeLessThanOrEqual(1);

    const navLinks = await bottomNav.getByRole("link").all();
    expect(navLinks).toHaveLength(5);
    for (const link of navLinks) {
      const box = await link.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    await selectedItem.evaluate((element) => element.focus());
    await expect(selectedItem).toBeFocused();
    await page.keyboard.press("Tab");
    const keyboardFocusedItem = bottomNav.getByRole("link", { name: "入力", exact: true });
    await expect(keyboardFocusedItem).toBeFocused();
    await expect
      .poll(() =>
        keyboardFocusedItem.evaluate((element) =>
          Number.parseFloat(getComputedStyle(element).outlineWidth),
        ),
      )
      .toBeGreaterThan(0);
  });

  test("@smoke @navigation [Issue #1738] /exportではSPヘッダーとナビ、PCドロワーが設定配下になる", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/export");

    const viewport = { width: 390, height: 844 };
    await page.setViewportSize(viewport);
    await page.goto("/export");
    await expect(page.getByRole("heading", { name: "データの書き出し", level: 1 })).toBeVisible();

    const header = page.locator("header");
    const title = header.getByText("設定", { exact: true });
    await expect(title).toBeVisible();
    await expect(title).toHaveCSS("white-space", "nowrap");

    const titleBox = await title.boundingBox();
    const searchBox = await header.locator(".app-header-search").boundingBox();
    if (!titleBox || !searchBox) {
      throw new Error("ヘッダータイトルまたは検索欄の描画範囲を取得できません");
    }
    expect(titleBox.x).toBeGreaterThanOrEqual(0);
    expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(viewport.width);
    expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(searchBox.x + 1);

    const bottomNav = page.getByRole("navigation", { name: "ボトムナビゲーション" });
    const settingsItem = bottomNav.getByRole("link", { name: "設定", exact: true });
    await expect(settingsItem).toHaveClass(/Mui-selected/);
    await expect(settingsItem).toHaveAttribute("aria-current", "page");
    await expect(settingsItem.locator(".app-bottom-nav-current-indicator")).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/export");
    const drawerSettingsItem = page
      .getByLabel("サイドメニュー")
      .getByRole("link", { name: "設定", exact: true });
    await expect(drawerSettingsItem).toHaveClass(/Mui-selected/);
    await expect(drawerSettingsItem).toHaveAttribute("aria-current", "page");
    await expect(drawerSettingsItem.locator(".app-nav-current-marker")).toBeVisible();
    const drawerSelectedFontWeight = await drawerSettingsItem.evaluate((element) => {
      const label = element.querySelector(".MuiListItemText-primary");
      return label ? getComputedStyle(label).fontWeight : "0";
    });
    expect(Number.parseInt(drawerSelectedFontWeight, 10)).toBeGreaterThanOrEqual(800);
  });

  test("@smoke @navigation 320px幅で全ナビ画面のヘッダー画面名が検索欄と重ならず省略されない", async ({
    page,
  }) => {
    const viewport = { width: 320, height: 844 };
    await page.setViewportSize(viewport);
    await gotoAuthenticated(page);

    const bottomNav = page.getByRole("navigation", { name: "ボトムナビゲーション" });
    for (const label of ["ホーム", "入力", "履歴", "使い方", "設定"]) {
      await bottomNav.getByRole("link", { name: label, exact: true }).click();

      const header = page.locator("header");
      const title = header.locator(".app-header-title");
      await expect(title).toHaveText(label);
      await expect(title).toBeVisible();
      await expectNoContentOverflow(title);
      await expectNoOverlapWithin(header, ".app-header-title", ".app-header-search");
      await expectNoHorizontalOverflow(page);

      const titleBox = await title.boundingBox();
      if (!titleBox) {
        throw new Error("ヘッダー画面名の描画範囲を取得できません");
      }
      expect(titleBox.x).toBeGreaterThanOrEqual(0);
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(viewport.width + 1);

      for (const button of [
        header.getByRole("button", { name: "検索する" }),
        header.getByRole("button", { name: "ユーザーメニューを開く" }),
      ]) {
        const buttonBox = await button.boundingBox();
        if (!buttonBox) {
          throw new Error("ヘッダーボタンの描画範囲を取得できません");
        }
        expect(buttonBox.width).toBeGreaterThanOrEqual(44);
        expect(buttonBox.height).toBeGreaterThanOrEqual(44);
      }
    }
  });

  test("@smoke @navigation シナリオN-1: SP幅でBottomNavigation 5タブが表示され、タップで各画面に遷移できる", async ({
    page,
  }) => {
    await gotoAuthenticated(page);
    await page.setViewportSize({ width: 390, height: 844 });

    // BottomNavigationが表示されることを確認
    const bottomNav = page.getByRole("navigation", { name: "ボトムナビゲーション" });
    await expect(bottomNav).toBeVisible();

    // 5つのタブが表示されることを確認（BottomNav 内に限定）
    await expect(bottomNav.getByRole("link", { name: "ホーム" })).toBeVisible();
    await expect(bottomNav.getByRole("link", { name: "入力", exact: true })).toBeVisible();
    await expect(bottomNav.getByRole("link", { name: "履歴" })).toBeVisible();
    await expect(bottomNav.getByRole("link", { name: "使い方", exact: true })).toBeVisible();
    await expect(bottomNav.getByRole("link", { name: "設定", exact: true })).toBeVisible();

    // 各タブをタップして遷移を確認
    await bottomNav.getByRole("link", { name: "ホーム" }).click();
    await expect(page).toHaveURL("/");

    await bottomNav.getByRole("link", { name: "入力", exact: true }).click();
    await expect(page).toHaveURL("/weeks/current/input");

    await bottomNav.getByRole("link", { name: "使い方", exact: true }).click();
    await expect(page).toHaveURL("/guide");

    await bottomNav.getByRole("link", { name: "設定", exact: true }).click();
    await expect(page).toHaveURL("/settings");
  });

  test("@smoke @navigation シナリオN-2: PC幅でBottomNavigationが非表示になり、Drawerが表示される", async ({
    page,
  }) => {
    await gotoAuthenticated(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // BottomNavigationが非表示またはDOMに存在しないことを確認
    const bottomNav = page.getByRole("navigation", { name: "ボトムナビゲーション" });
    await expect(bottomNav).not.toBeVisible();

    // Drawerが表示されることを確認
    await expect(page.getByLabel("サイドメニュー")).toBeVisible();
    await expect(page.locator(".MuiDrawer-paper")).toHaveCSS("box-shadow", "none");
  });

  test("@smoke @navigation シナリオN-3: DrawerのすべてのリンクからURL遷移できる", async ({
    page,
  }) => {
    await gotoAuthenticated(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // Drawer内のリンクをクリックして遷移を確認（Drawer に限定）
    const drawer = page.getByLabel("サイドメニュー");
    const homeLink = drawer.getByRole("link", { name: "ホーム", exact: true });
    await expect(homeLink).toHaveAttribute("aria-current", "page");
    await expect(homeLink.locator(".app-nav-current-marker")).toBeVisible();
    const homeFontWeight = await homeLink.evaluate((element) => {
      const label = element.querySelector(".MuiListItemText-primary");
      return label ? getComputedStyle(label).fontWeight : "0";
    });
    expect(Number.parseInt(homeFontWeight, 10)).toBeGreaterThanOrEqual(800);

    await homeLink.evaluate((element) => element.focus());
    await expect(homeLink).toBeFocused();
    await page.keyboard.press("Tab");
    const keyboardFocusedInputLink = drawer.getByRole("link", { name: "入力", exact: true });
    await expect(keyboardFocusedInputLink).toBeFocused();
    await expect
      .poll(() =>
        keyboardFocusedInputLink.evaluate((element) =>
          Number.parseFloat(getComputedStyle(element).outlineWidth),
        ),
      )
      .toBeGreaterThan(0);

    await keyboardFocusedInputLink.click();
    await expect(page).toHaveURL("/weeks/current/input");
    await expect(keyboardFocusedInputLink).toHaveAttribute("aria-current", "page");
    await expect(homeLink).not.toHaveAttribute("aria-current");

    await drawer.getByRole("link", { name: "設定", exact: true }).click();
    await expect(page).toHaveURL("/settings");

    await drawer.getByRole("link", { name: "使い方", exact: true }).click();
    await expect(page).toHaveURL("/guide");

    await drawer.getByRole("link", { name: "ホーム", exact: true }).click();
    await expect(page).toHaveURL("/");
  });

  test("@smoke @sidebar シナリオN-3.3: サイドバー閉じた状態でもアイコン付きナビで遷移できる", async ({
    page,
  }) => {
    await gotoAuthenticated(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    const drawer = page.getByLabel("サイドメニュー");

    // サイドバーを閉じる
    await drawer.getByRole("button", { name: "サイドバーを閉じる" }).click();

    await expect(drawer.getByText("ホーム")).not.toBeVisible();
    await expect(drawer.getByRole("button", { name: "サイドバーを開く" })).toBeVisible();

    // アイコン付きのナビ項目をクリックして遷移を確認
    await drawer.getByRole("link", { name: "入力", exact: true }).click();
    await expect(page).toHaveURL("/weeks/current/input");

    await drawer.getByRole("link", { name: "設定", exact: true }).click();
    await expect(page).toHaveURL("/settings");
    await drawer.getByRole("button", { name: "サイドバーを開く" }).click();
    await expect(drawer.getByText("ホーム")).toBeVisible();
    await expect(drawer.getByRole("button", { name: "サイドバーを閉じる" })).toBeVisible();
  });

  test("@smoke @navigation [Issue #1734] SP幅で履歴メニューが3等分1行になり320pxでも横スクロールしない", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoAuthenticated(page, "/weeks/2026-04-27");

    const historyMenu = page.getByRole("navigation", { name: "履歴メニュー" });
    await expect(historyMenu).toBeVisible();
    const weeklyLink = historyMenu.getByRole("link", { name: "週次サマリー" });
    await expect(weeklyLink).toHaveAttribute("aria-current", "page");
    await expect(weeklyLink.locator(".app-history-nav-current-indicator")).toBeVisible();
    const weeklyFontWeight = await weeklyLink.evaluate(
      (element) => getComputedStyle(element).fontWeight,
    );
    expect(Number.parseInt(weeklyFontWeight, 10)).toBeGreaterThanOrEqual(800);

    for (const viewport of [
      { width: 390, height: 844 },
      { width: 320, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await expectHistoryLinksInSingleRow(historyMenu, viewport.width, {
        expectEqualWidths: true,
      });

      const boxes = await measureHistoryLinkBoxes(historyMenu);
      for (const box of boxes) {
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await expectNoHorizontalOverflow(page);
      await expect(historyMenu.getByRole("heading", { name: "履歴", exact: true })).toBeHidden();
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    await expectHistoryLinksInSingleRow(historyMenu, 1280, { expectEqualWidths: false });
    await expect(historyMenu.getByRole("heading", { name: "履歴", exact: true })).toBeVisible();
  });

  test("@smoke @navigation [Issue #618] 履歴メニューから週次・月次・検索を切り替えられる", async ({
    page,
  }) => {
    const historyMenu = page.getByRole("navigation", { name: "履歴メニュー" });
    const currentMonth = getCurrentMonth();

    await gotoAuthenticated(page, "/weeks/2026-04-27");
    await expect(historyMenu).toBeVisible();
    await expect(historyMenu.getByRole("link", { name: "週次サマリー" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(historyMenu.getByRole("link", { name: "月次サマリー" })).toHaveAttribute(
      "href",
      "/months/2026-04",
    );

    await historyMenu.getByRole("link", { name: "月次サマリー" }).click();
    await expect(page).toHaveURL("/months/2026-04");
    await expect(historyMenu.getByRole("link", { name: "月次サマリー" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const currentWeekLink = historyMenu.getByRole("link", { name: "週次サマリー" });
    const currentWeekPath = await currentWeekLink.getAttribute("href");
    expect(currentWeekPath).toMatch(/^\/weeks\/\d{4}-\d{2}-\d{2}$/);
    if (currentWeekPath === null) {
      throw new Error("週次サマリーのリンク先がありません");
    }

    await currentWeekLink.click();
    await expect(page).toHaveURL(currentWeekPath);
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();

    await page
      .getByRole("navigation", { name: "履歴メニュー" })
      .getByRole("link", { name: "履歴検索" })
      .click();
    await expect(page).toHaveURL("/search");
    await expect(page.getByRole("heading", { name: "履歴検索", level: 1 })).toBeVisible();

    await page
      .getByRole("navigation", { name: "履歴メニュー" })
      .getByRole("link", { name: "月次サマリー" })
      .click();
    await expect(page).toHaveURL(`/months/${currentMonth}`);
    await expect(page.getByRole("heading", { name: "月次サマリー", level: 1 })).toBeVisible();

    await page
      .getByRole("navigation", { name: "履歴メニュー" })
      .getByRole("link", { name: "履歴検索" })
      .click();
    await expect(page).toHaveURL("/search");
    await expect(page.getByRole("heading", { name: "履歴検索", level: 1 })).toBeVisible();

    await page
      .getByRole("navigation", { name: "履歴メニュー" })
      .getByRole("link", { name: "週次サマリー" })
      .click();
    await expect(page).toHaveURL(currentWeekPath);
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();

    await page.goto(`/months/${currentMonth}?date=${currentMonth}-10`);
    await expect(historyMenu.getByRole("link", { name: "月次サマリー" })).toHaveAttribute(
      "href",
      `/months/${currentMonth}?date=${currentMonth}-10`,
    );

    await page.goto(`/search?q=${encodeURIComponent("店")}&from=${currentMonth}-01`);
    await expect(historyMenu.getByRole("link", { name: "履歴検索" })).toHaveAttribute(
      "href",
      `/search?q=${encodeURIComponent("店")}&from=${currentMonth}-01`,
    );
    await expect(historyMenu.getByRole("link", { name: "履歴検索" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    const searchLink = historyMenu.getByRole("link", { name: "履歴検索" });
    const monthlyLink = historyMenu.getByRole("link", { name: "月次サマリー" });
    await monthlyLink.evaluate((element) => element.focus());
    await expect(monthlyLink).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(searchLink).toBeFocused();
    await expect
      .poll(() =>
        searchLink.evaluate((element) => Number.parseFloat(getComputedStyle(element).outlineWidth)),
      )
      .toBeGreaterThan(0);
    await searchLink.press("Enter");
    await expect(page).toHaveURL(`/search?q=${encodeURIComponent("店")}&from=${currentMonth}-01`);
  });

  test("@smoke @navigation [Issue #136] 週別支出推移がPC/SP幅に収まる", async ({ page }) => {
    // グラフ描画に必要な支出を今週分として保存する
    await gotoAuthenticated(page, "/weeks/current/input");
    await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible();
    try {
      await saveExpense(page, "週別推移用ストア", "3000");
      const weekStartDate = getCurrentWeekStartDate();
      await page.goto(`/weeks/${weekStartDate}`);
      await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible();

      for (const viewport of [
        { width: 390, height: 844, expectedChartHeight: "220" },
        { width: 1280, height: 800, expectedChartHeight: "220" },
      ]) {
        await page.setViewportSize(viewport);

        const chart = page.getByTestId("weekly-expense-trend-chart");
        await expect(chart).toBeVisible({ timeout: 15_000 });
        await expect(page.getByRole("img", { name: "週別支出推移グラフ" })).toHaveAttribute(
          "data-chart-height",
          viewport.expectedChartHeight,
        );

        let previousChartBox = "";
        await expect
          .poll(
            async () => {
              const currentChartBox = JSON.stringify(await chart.boundingBox());
              const stable = currentChartBox === previousChartBox;
              previousChartBox = currentChartBox;
              return stable;
            },
            { timeout: 10_000 },
          )
          .toBe(true);
        await expect
          .poll(
            () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
            { timeout: 5000 },
          )
          .toBe(true);
      }
    } finally {
      await cleanupE2eExpenseEntries({ page });
    }
  });

  test("@smoke @navigation シナリオN-10: 既存のURL構造が維持されている", async ({ page }) => {
    // 各URLに直接アクセスして404にならないことを確認
    // 最初だけ gotoAuthenticated で認証し、以降は page.goto でページ遷移する
    await gotoAuthenticated(page, "/");
    await expect(page.getByText("今週のダッシュボード")).toBeVisible();

    await page.goto("/weeks/current/input");
    // Issue #181: ReceiptForm → ExpenseEntryForm に変更
    await expect(page.getByLabel("店舗名 / 支払先")).toBeVisible();

    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "設定", level: 1 })).toBeVisible();

    await page.goto("/guide");
    await expect(page.getByRole("heading", { name: "使い方", level: 1 })).toBeVisible();

    const weekStartDate = getCurrentWeekStartDate();
    await page.goto(`/weeks/${weekStartDate}`);
    await expect(page.getByRole("heading", { name: "週次サマリー", level: 1 })).toBeVisible({
      timeout: 15_000,
    });
  });
});
