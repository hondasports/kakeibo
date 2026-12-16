import { expect, test, type Locator, type Page } from "@playwright/test";
import { getCurrentClerkTokenIdentifier, gotoAuthenticated } from "./helpers/auth";
import { cleanupGroupMembershipsByUser } from "./helpers/cleanup";
import { seedGroupMemberForUser } from "./helpers/seed";
import { expandDangerZone } from "./helpers/ui";
import { expectNoHorizontalOverflow } from "./helpers/viewport";

async function expectVisibleFocusRing(locator: Locator, target: "input-root" | "self") {
  const outline = await locator.evaluate((element, measureTarget) => {
    const focusTarget =
      measureTarget === "input-root" ? element.closest(".MuiInputBase-root") : element;
    if (!focusTarget) return { style: "none", width: 0 };
    const style = getComputedStyle(focusTarget);
    return { style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth) };
  }, target);
  expect(outline.width).toBeGreaterThan(0);
  expect(outline.style).not.toBe("none");
}

async function expectTapTargetInsideViewport(locator: Locator, viewportWidth: number) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("タップ対象の描画範囲を取得できません");
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(viewportWidth + 1);
}

async function expectZeroTransitionDurations(locator: Locator) {
  const transitionDurations = await locator.evaluate((element) =>
    window
      .getComputedStyle(element)
      .transitionDuration.split(",")
      .map((value) => value.trim()),
  );
  expect(transitionDurations.every((duration) => duration === "0s")).toBe(true);
}

async function tabToTarget(page: Page, locator: Locator, targetName: string, maxPresses = 60) {
  let reached = false;
  for (let pressCount = 0; pressCount < maxPresses; pressCount += 1) {
    reached = await locator.evaluate((element) => element === document.activeElement);
    if (reached) break;
    await page.keyboard.press("Tab");
  }
  if (!reached) {
    reached = await locator.evaluate((element) => element === document.activeElement);
  }
  expect(reached, `${targetName}へTabキー${maxPresses}回以内に到達できませんでした`).toBe(true);
}

test("@smoke @group-access 唯一ownerは退会をブロックされ、owner譲渡後に退会確認へ進める", async ({
  page,
}) => {
  let currentUserId: string | undefined;
  let memberUserId: string | undefined;
  try {
    await gotoAuthenticated(page, "/settings");
    currentUserId = await getCurrentClerkTokenIdentifier(page);
    const seeded = await seedGroupMemberForUser(
      currentUserId,
      "退会譲渡先",
      "e2e-account-deletion@example.com",
    );
    memberUserId = seeded.memberUserId;

    await page.getByRole("link", { name: "アカウントを削除" }).click();
    await expect(page.getByRole("heading", { name: "アカウントを削除できません" })).toBeVisible();
    await expect(page.getByText("唯一のオーナーです・メンバー 2人")).toBeVisible();

    const openGroupButton = page.getByRole("button", { name: "グループ設定を開く" });
    const blockedBackButton = page.getByRole("button", { name: "設定に戻る" });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const target of [openGroupButton, blockedBackButton]) {
        await expectTapTargetInsideViewport(target, width);
      }
      await expectNoHorizontalOverflow(page);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    await openGroupButton.click();
    await expandDangerZone(page);
    await page.getByTestId("ownership-transfer-target-select").getByRole("combobox").click();
    await page.getByRole("option", { name: "退会譲渡先" }).click();
    await page.getByTestId("ownership-transfer-request-button").click();
    await page.getByRole("button", { name: "オーナー権限を譲渡する" }).click();
    await expect(page.getByText("オーナー権限を譲渡しました")).toBeVisible({ timeout: 15_000 });

    await page.goto("/settings/account/delete");
    await expect(page.getByRole("heading", { name: "アカウントを削除します" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("この操作は取り消せません。")).toBeVisible();
    await expect(page.getByText(/サポート（hondasports@gmail.com）/)).toBeVisible();
    await expect(page.locator(".app-main .MuiPaper-root")).toHaveCount(0);
    await expect(page.locator(".app-main .MuiAlert-root")).toHaveCount(0);

    const button = page.getByRole("button", { name: "アカウントを削除する" });
    const confirmationInput = page.getByRole("textbox", { name: "確認用入力" });
    const accountEmail = process.env.E2E_CLERK_USER_EMAIL;
    if (!accountEmail) throw new Error("E2E_CLERK_USER_EMAIL is not set");
    const emailInput = page.getByRole("textbox", { name: "メールアドレス入力" });
    const backButton = page.getByRole("button", { name: "設定に戻る" });
    await expect(button).toBeDisabled();

    // 実ブラウザでだけ確認できるキーボードフォーカス・44pxのタップ領域・reduced motion時のtransitionを確かめる（#1786）。
    await tabToTarget(page, confirmationInput, "確認用入力");
    await expect(confirmationInput).toBeFocused();
    await expectVisibleFocusRing(confirmationInput, "input-root");
    await page.keyboard.insertText("削");
    await expect(button).toBeDisabled();
    await page.keyboard.insertText("除");
    await page.keyboard.press("Tab");
    await expect(emailInput).toBeFocused();
    await expectVisibleFocusRing(emailInput, "input-root");
    await page.keyboard.type(accountEmail);
    await expect(button).toBeEnabled();
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
    await expectVisibleFocusRing(button, "self");

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectZeroTransitionDurations(button);
    await expectZeroTransitionDurations(confirmationInput);
    await page.emulateMedia({ reducedMotion: "no-preference" });

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const target of [confirmationInput, emailInput, button, backButton]) {
        await expectTapTargetInsideViewport(target, width);
      }
      await expectNoHorizontalOverflow(page);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await expectNoHorizontalOverflow(page);
  } finally {
    // seedユーザーの削除認可には本人の所属が必要なため、本人は最後に片付ける。
    try {
      if (memberUserId && currentUserId) {
        await cleanupGroupMembershipsByUser(memberUserId, currentUserId);
      }
    } finally {
      if (currentUserId) await cleanupGroupMembershipsByUser(currentUserId);
    }
  }
});

// 状況画面のフォーカス表示・SPのタップ領域・reduced motion時のtransitionは jsdom では確かめられないためブラウザで確認する（#1787）。
test("@smoke 退会要求がない状況画面は文字で区別し、キーボードと44pxのタップ領域に対応する", async ({
  page,
}) => {
  await gotoAuthenticated(page, "/settings/account/delete/status", { ensureGroup: false });

  await expect(page.getByText("要求なし")).toBeVisible();
  await expect(page.getByRole("img", { name: "Suzumemo スズメモ" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "アカウント削除の要求が見つかりません" }),
  ).toBeVisible();
  await expect(page.getByText(/進行中のアカウント削除処理がありません/)).toBeVisible();
  await expect(page.locator("main .MuiPaper-root")).toHaveCount(0);

  const backButton = page.getByRole("button", { name: "設定に戻る" });
  await expect(backButton).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expectTapTargetInsideViewport(backButton, width);
    await expectNoHorizontalOverflow(page);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await expectNoHorizontalOverflow(page);

  await tabToTarget(page, backButton, "設定に戻る");
  await expect(backButton).toBeFocused();
  await expectVisibleFocusRing(backButton, "self");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expectZeroTransitionDurations(backButton);
  await page.emulateMedia({ reducedMotion: "no-preference" });
});
