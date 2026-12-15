import { test, expect } from "@playwright/test";
import { bypassClerkBotDetection } from "./helpers/auth";
import { expectNoHorizontalOverflow } from "./helpers/viewport";

/**
 * 公開・異常系ページ E2E（Milestone 23 / #249-#255, #266, #268）
 *
 * 未ログインでも閲覧できる公開ページ、404、メンテナンス、Error Boundary を確認する。
 * Clerkのログイン状態を持たない新規contextで実行し、Vercelの保護cookieは維持する。
 */

type StatusPageActionCase = {
  path: string;
  actionRole: "button" | "link";
  actionName: string;
};

const statusPageActionCases: StatusPageActionCase[] = [
  {
    path: "/this-route-does-not-exist-m23",
    actionRole: "link",
    actionName: "ホームへ戻る",
  },
  {
    path: "/maintenance",
    actionRole: "button",
    actionName: "再読み込み",
  },
  {
    path: "/__e2e__/app-error-boundary",
    actionRole: "button",
    actionName: "再読み込み",
  },
];

test.describe("公開・異常系ページ", () => {
  test("@public @smoke 未ログインで /privacy を表示できる (#249)", async ({ page }) => {
    await page.goto("/privacy");

    await expect(
      page.getByRole("heading", { name: "プライバシーポリシー", level: 1 }),
    ).toBeVisible();
  });

  test("@public @smoke 未ログインで /terms を表示できる (#250)", async ({ page }) => {
    await page.goto("/terms");

    await expect(page.getByRole("heading", { name: "利用規約", level: 1 })).toBeVisible();
  });

  test("@public 法務ページの目次リンクで各節へ移動できる (#1790)", async ({ page }) => {
    const legalPages = [
      { path: "/privacy", linkName: "お問い合わせ先", targetId: "お問い合わせ先" },
      { path: "/terms", linkName: "準拠法・管轄", targetId: "準拠法・管轄" },
    ];

    for (const legalPage of legalPages) {
      await page.goto(legalPage.path);
      const toc = page.getByRole("navigation", { name: "目次" });
      const link = toc.getByRole("link", { name: legalPage.linkName });
      await expect(link).toBeVisible();

      await link.click();

      await expect
        .poll(() => page.evaluate(() => decodeURIComponent(window.location.hash)))
        .toBe(`#${legalPage.targetId}`);
      const target = page.locator(`[id="${legalPage.targetId}"]`);
      await expect(target).toBeVisible();
      await expect
        .poll(() =>
          target.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return rect.top >= 0 && rect.top < window.innerHeight;
          }),
        )
        .toBe(true);
    }
  });

  test("@public 法務ページの目次リンクはキーボードで操作できる (#1790)", async ({ page }) => {
    await page.goto("/terms");
    const link = page
      .getByRole("navigation", { name: "目次" })
      .getByRole("link", { name: "AI解析・自動分類機能" });

    for (let index = 0; index < 30; index += 1) {
      if (await link.evaluate((element) => element.ownerDocument.activeElement === element)) {
        break;
      }
      await page.keyboard.press("Tab");
    }
    await expect(link).toBeFocused();

    await page.keyboard.press("Enter");

    await expect
      .poll(() => page.evaluate(() => decodeURIComponent(window.location.hash)))
      .toBe("#AI解析・自動分類機能");
  });

  // PCの行長、SPのタップ領域、:focus-visible、reduced motion時のtransitionは jsdom では確かめられないためブラウザで確認する（#1790）。
  test("@public 法務ページはPCの行長を抑えSPの目次リンクを44px以上にする (#1790)", async ({
    page,
  }) => {
    const legalPages = [
      { path: "/privacy", linkName: "利用目的" },
      { path: "/terms", linkName: "禁止事項" },
    ];

    for (const legalPage of legalPages) {
      await page.goto(legalPage.path);
      const tocLink = page
        .getByRole("navigation", { name: "目次" })
        .getByRole("link", { name: legalPage.linkName });
      await expect(tocLink).toBeVisible();

      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        const box = await tocLink.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);

        const footerLinks = await page.locator("footer a").all();
        for (const footerLink of footerLinks) {
          const footerBox = await footerLink.boundingBox();
          expect(footerBox?.height ?? 0).toBeGreaterThanOrEqual(44);
          expect(footerBox?.width ?? 0).toBeGreaterThanOrEqual(44);
        }
        await expectNoHorizontalOverflow(page);
      }

      await page.setViewportSize({ width: 1280, height: 800 });
      await expectNoHorizontalOverflow(page);
      const articleBox = await page.locator("main article").boundingBox();
      expect(articleBox?.width ?? 0).toBeGreaterThanOrEqual(560);
      expect(articleBox?.width ?? 0).toBeLessThanOrEqual(720);
      await expect(page.locator("main .MuiPaper-root")).toHaveCount(0);
      await expect(page.locator("main .MuiTouchRipple-root")).toHaveCount(0);

      for (let index = 0; index < 30; index += 1) {
        if (await tocLink.evaluate((element) => element.ownerDocument.activeElement === element)) {
          break;
        }
        await page.keyboard.press("Tab");
      }
      await expect(tocLink).toBeFocused();
      const focusOutline = await tocLink.evaluate((element) => {
        const style = window.getComputedStyle(element);
        return { style: style.outlineStyle, width: style.outlineWidth };
      });
      expect(focusOutline.style).not.toBe("none");
      expect(focusOutline.width).not.toBe("0px");

      await page.emulateMedia({ reducedMotion: "reduce" });
      const transitionDurations = await tocLink.evaluate((element) =>
        window
          .getComputedStyle(element)
          .transitionDuration.split(",")
          .map((value) => value.trim()),
      );
      expect(transitionDurations.every((duration) => duration === "0s")).toBe(true);
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }
  });

  test("@public @smoke 未ログインで /updates を表示できる (#285/#1791)", async ({ page }) => {
    await page.goto("/updates");

    await expect(page.getByRole("heading", { name: "Suzumemoの更新履歴", level: 1 })).toBeVisible();
    const footer = page.locator("footer");
    await expect(footer.getByRole("link", { name: "プライバシーポリシー" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    await expect(footer.getByRole("link", { name: "利用規約" })).toHaveAttribute("href", "/terms");
    await expect(footer.getByRole("link", { name: "更新履歴" })).toHaveAttribute(
      "href",
      "/updates",
    );
    await expect(page.locator("main .MuiPaper-root")).toHaveCount(0);
  });

  // フッターリンクのタップ領域・:focus-visible・reduced motion時のtransitionは jsdom では確かめられないためブラウザで確認する（#1791）。
  test("@public 更新履歴のフッターリンクはSPで44px以上でキーボードフォーカスとreduced motionに対応する (#1791)", async ({
    page,
  }) => {
    await page.goto("/updates");
    const footer = page.locator("footer");
    const footerLinks = [
      footer.getByRole("link", { name: "プライバシーポリシー" }),
      footer.getByRole("link", { name: "利用規約" }),
      footer.getByRole("link", { name: "更新履歴" }),
      footer.getByRole("link", { name: "GitHub" }),
    ];

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const link of footerLinks) {
        await expect(link).toBeVisible();
        const box = await link.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      }
      await expectNoHorizontalOverflow(page);
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    await expectNoHorizontalOverflow(page);

    const privacyLink = footerLinks[0];
    for (let index = 0; index < 20; index += 1) {
      if (
        await privacyLink.evaluate((element) => element.ownerDocument.activeElement === element)
      ) {
        break;
      }
      await page.keyboard.press("Tab");
    }
    await expect(privacyLink).toBeFocused();
    const focusOutline = await privacyLink.evaluate((element) => {
      const style = window.getComputedStyle(element);
      return { style: style.outlineStyle, width: style.outlineWidth };
    });
    expect(focusOutline.style).not.toBe("none");
    expect(focusOutline.width).not.toBe("0px");

    await page.emulateMedia({ reducedMotion: "reduce" });
    const transitionDurations = await privacyLink.evaluate((element) =>
      window
        .getComputedStyle(element)
        .transitionDuration.split(",")
        .map((value) => value.trim()),
    );
    expect(transitionDurations.every((duration) => duration === "0s")).toBe(true);
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });

  test("@public 未ログインで存在しないURLに404を表示し、主ボタンを1つに絞る (#253/#266/#1792)", async ({
    page,
  }) => {
    await page.goto("/this-route-does-not-exist-m23");

    await expect(
      page.getByRole("heading", { name: "お探しのページは見つかりませんでした", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "ホームへ戻る" })).toBeVisible();
    await expect(page.locator("main .MuiButton-root")).toHaveCount(1);

    const footer = page.locator("footer");
    await expect(footer.getByRole("link", { name: "更新履歴" })).toHaveAttribute(
      "href",
      "/updates",
    );
    await expect(footer.getByRole("link", { name: "プライバシーポリシー" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    await expect(footer.getByRole("link", { name: "利用規約" })).toHaveAttribute("href", "/terms");
  });

  test("@public 未ログインのログイン画面から法務ページへリンクできる (#249/#250)", async ({
    page,
  }) => {
    await bypassClerkBotDetection(page);
    await page.goto("/");

    // デプロイ環境ではClerk初期化に10秒を超えることがあるため余裕を持たせる
    await expect(page.getByRole("button", { name: "Googleでログイン" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole("link", { name: "プライバシーポリシー" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    await expect(page.getByRole("link", { name: "利用規約" })).toHaveAttribute("href", "/terms");
    await expect(page.getByText("© 2026 Tatsuya Miyamoto")).toBeVisible();
    await expect(page.getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/hondasports",
    );
  });

  test("@public 未ログインで /maintenance を表示し、主ボタンを1つに絞る (#255/#1792)", async ({
    page,
  }) => {
    await page.goto("/maintenance");

    await expect(
      page.getByRole("heading", { name: "ただいまメンテナンス中です", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "再読み込み" })).toBeVisible();
    await expect(page.locator("main .MuiButton-root")).toHaveCount(1);

    const footer = page.locator("footer");
    await expect(footer.getByRole("link", { name: "プライバシーポリシー" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    await expect(footer.getByRole("link", { name: "利用規約" })).toHaveAttribute("href", "/terms");
  });

  test("@public 未ログインで Error Boundary のデザイン画面を表示する (#254/#268/#1792)", async ({
    page,
  }) => {
    await page.goto("/__e2e__/app-error-boundary");

    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByText("エラーが発生しています")).toBeVisible();
    await expect(page.getByRole("img", { name: "Suzumemo スズメモ" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "画面をうまく表示できませんでした" }),
    ).toBeVisible();
    await expect(page.getByText(/再読み込みで直ることがあります。直らないときは/)).toBeVisible();
    await expect(page.getByRole("button", { name: "再読み込み" })).toBeVisible();
    await expect(page.getByRole("link", { name: "ホームへ戻る" })).toHaveAttribute("href", "/");
    await expect(page.getByRole("button", { name: "ホームへ戻る" })).toHaveCount(0);
    await expect(page.locator("main .MuiButton-root")).toHaveCount(1);
  });

  // フォーカス表示（:focus-visible の実描画）、SPのタップ領域、reduced motion時のtransitionは jsdom では確かめられないためブラウザで確認する（#1792）。
  test("@public 状態画面の主ボタンはSPで44px以上でキーボードフォーカスとreduced motionに対応する (#1792)", async ({
    page,
  }) => {
    for (const statusPage of statusPageActionCases) {
      await page.goto(statusPage.path);
      const action = page.getByRole(statusPage.actionRole, { name: statusPage.actionName });
      await expect(action).toBeVisible();

      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        const box = await action.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        await expectNoHorizontalOverflow(page);
      }

      await page.setViewportSize({ width: 1280, height: 800 });
      await expectNoHorizontalOverflow(page);

      for (let index = 0; index < 20; index += 1) {
        if (await action.evaluate((element) => element.ownerDocument.activeElement === element)) {
          break;
        }
        await page.keyboard.press("Tab");
      }
      await expect(action).toBeFocused();
      const focusOutline = await action.evaluate((element) => {
        const style = window.getComputedStyle(element);
        return { style: style.outlineStyle, width: style.outlineWidth };
      });
      expect(focusOutline.style).not.toBe("none");
      expect(focusOutline.width).not.toBe("0px");

      await page.emulateMedia({ reducedMotion: "reduce" });
      const transitionDurations = await action.evaluate((element) =>
        window
          .getComputedStyle(element)
          .transitionDuration.split(",")
          .map((value) => value.trim()),
      );
      expect(transitionDurations.every((duration) => duration === "0s")).toBe(true);
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }
  });
});
