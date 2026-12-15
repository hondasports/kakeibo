import { expect, test, type Page } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers/viewport";

const fixturePath = "/__e2e__/auth-status";

type AuthStatusAction = {
  name: string;
  role: "button" | "link";
};

type AuthStatusCase = {
  state: string;
  heading: string;
  actions: AuthStatusAction[];
};

const authStatusCases: AuthStatusCase[] = [
  {
    state: "sync-failure",
    heading: "データ同期の準備に失敗しました",
    actions: [
      { name: "再読み込み", role: "button" },
      { name: "ログアウトしてログインし直す", role: "button" },
    ],
  },
  {
    state: "initialization-failure",
    heading: "アカウントの初期化に失敗しました",
    actions: [{ name: "もう一度試す", role: "button" }],
  },
  {
    state: "callback",
    heading: "Googleログインを処理中",
    actions: [],
  },
  {
    state: "callback-stalled",
    heading: "Googleログインを処理中",
    actions: [{ name: "ログイン画面に戻る", role: "link" }],
  },
];

async function expectActionFocusAndReducedMotion(
  page: Page,
  actionName: string,
  role: "button" | "link" = "button",
) {
  const action = page.getByRole(role, { name: actionName });
  await expect(action).toBeVisible();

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

test.describe("認証状態画面", () => {
  // ボタンの実描画サイズと横はみ出しは jsdom では確かめられないためブラウザで確認する（#1789）。
  test("@public 認証状態画面の操作はSPとPCで横はみ出しせず44px以上になる (#1789)", async ({
    page,
  }) => {
    for (const statusCase of authStatusCases) {
      await page.goto(`${fixturePath}?state=${statusCase.state}`);
      await expect(page.getByRole("heading", { name: statusCase.heading, level: 1 })).toBeVisible();
      await expect(page.locator("main .MuiButton-root")).toHaveCount(statusCase.actions.length);
      await expect(page.locator("main .MuiPaper-root")).toHaveCount(0);

      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        for (const statusAction of statusCase.actions) {
          const action = page.getByRole(statusAction.role, { name: statusAction.name });
          await expect(action).toBeVisible();
          const box = await action.boundingBox();
          expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
          expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
        }
        await expectNoHorizontalOverflow(page);
      }

      await page.setViewportSize({ width: 1280, height: 800 });
      await expectNoHorizontalOverflow(page);
    }
  });

  // :focus-visible の実描画と reduced motion 時の transition / animation は jsdom では確かめられない（#1789）。
  test("@public 認証状態画面の操作とロゴアニメーションはキーボードフォーカスとreduced motionに対応する (#1789)", async ({
    page,
  }) => {
    await page.goto(`${fixturePath}?state=sync-failure`);
    await expectActionFocusAndReducedMotion(page, "再読み込み");
    await expectActionFocusAndReducedMotion(page, "ログアウトしてログインし直す");

    await page.goto(`${fixturePath}?state=callback-stalled`);
    await expectActionFocusAndReducedMotion(page, "ログイン画面に戻る", "link");

    await page.goto(`${fixturePath}?state=callback`);
    await expect(page.getByRole("status", { name: "Googleログイン処理中" })).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    const animationDurations = await page
      .locator(".suzumemo-loading-letter")
      .first()
      .evaluate((element) =>
        window
          .getComputedStyle(element)
          .animationDuration.split(",")
          .map((value) => value.trim()),
      );
    expect(animationDurations.every((duration) => duration === "0s")).toBe(true);
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });

  test("@public 全画面ローディングは状態見出しをSPとPCで横はみ出しせず表示する (#1789)", async ({
    page,
  }) => {
    await page.goto(`${fixturePath}?state=loading`);
    await expect(page.getByRole("status", { name: "データ同期を確認中" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "データ同期を確認中", level: 2 })).toBeVisible();

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expectNoHorizontalOverflow(page);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await expectNoHorizontalOverflow(page);
  });
});
