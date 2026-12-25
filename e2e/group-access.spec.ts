import { expect, test, type Page } from "@playwright/test";
import {
  expectInputRootHeight,
  expectMinTapTarget,
  expectNoTransitionWhenReducedMotion,
  expectVisibleFocusOutline,
  tabUntilFocused,
} from "./helpers/accessibility";
import { getCurrentClerkTokenIdentifier, gotoAuthenticated } from "./helpers/auth";
import {
  cleanupE2eExpenseEntriesByUser,
  cleanupGroupInvitationsByUser,
  cleanupGroupMembershipsByUser,
  setE2eGroupMemberRole,
} from "./helpers/cleanup";
import { seedGroupMemberForUser, seedPendingGroupInvitationForUser } from "./helpers/seed";
import { withInvitationTestGroups } from "./helpers/invitationGroups";
import { invitationGroupOperationsForPage } from "./helpers/invitationGroupClient";
import { expandDangerZone } from "./helpers/ui";
import { expectNoHorizontalOverflow } from "./helpers/viewport";

async function expandGroupManagement(page: Page) {
  const trigger = page.getByRole("button", { name: "管理する" });
  await trigger.waitFor({ state: "visible" });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") {
    await trigger.click();
  }
}

/** cleanup 後に Convex subscription が未所属状態へ反映されるまで待つ */
async function waitForGroupSetupRedirect(page: Page) {
  await page.goto("/");
  await expect
    .poll(
      async () => {
        const pathname = new URL(page.url()).pathname;
        if (pathname === "/group/setup") {
          return pathname;
        }
        await page.reload({ waitUntil: "domcontentloaded" });
        return new URL(page.url()).pathname;
      },
      { timeout: 30_000, intervals: [1000, 2000, 3000] },
    )
    .toBe("/group/setup");
}

test.describe("グループアクセス", () => {
  let currentUserIdForCleanup: string | undefined;
  let seededMemberUserIdForCleanup: string | undefined;
  /** 作成したグループで保存した支出。所属の削除だけでは消えないため、先に消す */
  let createdExpenseInNewGroup = false;

  test.afterEach(async ({ page }, testInfo) => {
    try {
      if ((currentUserIdForCleanup || seededMemberUserIdForCleanup) && !page.isClosed()) {
        if (testInfo.status !== testInfo.expectedStatus) {
          try {
            await testInfo.attach("before-group-cleanup", {
              body: await page.screenshot(),
              contentType: "image/png",
            });
          } catch {
            testInfo.annotations.push({
              type: "cleanup",
              description: "失敗時の画面証跡を取得できませんでした",
            });
          }
        }
        try {
          await page.goto("about:blank");
        } catch {
          if (!page.isClosed()) await page.close();
        }
        if (!page.isClosed()) await expect(page).toHaveURL("about:blank");
      }
    } finally {
      try {
        if (seededMemberUserIdForCleanup) {
          await cleanupGroupMembershipsByUser(
            seededMemberUserIdForCleanup,
            currentUserIdForCleanup,
          );
          seededMemberUserIdForCleanup = undefined;
        }
      } finally {
        if (currentUserIdForCleanup) {
          try {
            if (createdExpenseInNewGroup) {
              await cleanupE2eExpenseEntriesByUser(currentUserIdForCleanup);
              createdExpenseInNewGroup = false;
            }
            await cleanupGroupInvitationsByUser(currentUserIdForCleanup);
          } finally {
            try {
              await cleanupGroupMembershipsByUser(currentUserIdForCleanup);
            } finally {
              currentUserIdForCleanup = undefined;
            }
          }
        }
      }
    }
  });

  // グループ作成直後に続けて名称変更まで確認し、未所属→作成の重いセットアップを共有する（#1159）。
  test("@smoke @group-access 未所属ユーザーは /group/setup に誘導され、グループ作成・最初の1件・設定・名称変更まで進める", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/", { ensureGroup: false });

    const currentUserId = await getCurrentClerkTokenIdentifier(page);
    currentUserIdForCleanup = currentUserId;
    await page.goto("about:blank");
    await cleanupGroupMembershipsByUser(currentUserId);

    await waitForGroupSetupRedirect(page);
    await expect(
      page.getByRole("heading", { level: 1, name: "グループを作成", exact: true }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "グループを作成" })).toBeEnabled({
      timeout: 15_000,
    });

    await page.getByRole("textbox", { name: "グループ名" }).fill("佐藤家");
    await page.getByRole("button", { name: "グループを作成" }).click();

    // 作成後は最初の1件の画面へ進み、金額と種類だけで保存すると今日のマスが埋まる
    await expect(page).toHaveURL("/welcome");
    await expect(page.getByRole("heading", { level: 1, name: "今日の1件" })).toBeVisible({
      timeout: 15_000,
    });
    const todayCell = page
      .getByRole("list", { name: "今週の記録" })
      .locator('li[aria-current="date"]');
    await expect(todayCell).toContainText("記録なし");
    await page.getByRole("textbox", { name: "金額" }).fill("1280");
    createdExpenseInNewGroup = true;
    await page.getByRole("button", { name: "保存する" }).click();
    await expect(todayCell).toContainText("1件", { timeout: 15_000 });
    await expect(todayCell).toContainText("1,280円");
    await expect(todayCell).toContainText("✓ 保存");

    // スマホ幅では、入力欄（金額・種類・お店・日付）と保存ボタンが最初の画面に収まる
    const desktopViewport = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/welcome");
    await expect(page.getByRole("heading", { level: 1, name: "今日の1件" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("textbox", { name: "金額" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "その他" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("textbox", { name: "お店（任意）" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("combobox", { name: "日付" })).toBeInViewport({ ratio: 1 });
    const saveButton = page.getByRole("button", { name: "保存する" });
    await expect(saveButton).toBeInViewport({ ratio: 1 });

    // 縦が短く入力欄が収まらない画面でも、保存ボタンは画面下に固定されて最初から押せる
    await page.setViewportSize({ width: 390, height: 600 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight))
      .toBe(true);
    await expect(saveButton).toBeInViewport({ ratio: 1 });
    const bottomNavigation = page.getByRole("navigation", { name: "ボトムナビゲーション" });
    await expect(bottomNavigation).toBeVisible();
    const [saveButtonBox, bottomNavigationBox] = await Promise.all([
      saveButton.boundingBox(),
      bottomNavigation.boundingBox(),
    ]);
    if (!saveButtonBox || !bottomNavigationBox) {
      throw new Error("保存ボタンまたは下部ナビの描画範囲を取得できませんでした");
    }
    expect(saveButtonBox.y + saveButtonBox.height).toBeLessThanOrEqual(bottomNavigationBox.y);
    if (desktopViewport) await page.setViewportSize(desktopViewport);

    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "グループ", level: 2 })).toBeVisible();
    await expandGroupManagement(page);
    await expect(page.getByRole("heading", { name: "グループ情報", level: 3 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "メンバー管理", level: 3 })).toBeVisible();
    const auditLogToggle = page
      .getByTestId("management-audit-log-section")
      .getByRole("button", { name: "管理操作ログ" });
    await expect(auditLogToggle).toHaveAttribute("aria-expanded", "false");
    await auditLogToggle.click();
    await expect(auditLogToggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("group-management-audit-log-list-empty")).toHaveText(
      "管理操作の履歴はまだありません。",
    );

    // 続けて owner としてグループ名を変更し、監査ログへ記録されることを確認する。
    const nameInput = page.getByRole("textbox", { name: "グループ名" });
    await expect(nameInput).toHaveValue("佐藤家");
    await nameInput.fill("鈴木家");
    await page.getByTestId("group-info-section").getByRole("button", { name: "保存" }).click();

    await expect(page.getByText("グループ名を更新しました")).toBeVisible({ timeout: 15_000 });
    await expect(nameInput).toHaveValue("鈴木家");
    await expect(page.getByRole("heading", { name: "管理操作ログ", level: 3 })).toBeVisible();
    await expect(page.getByText("グループ名を変更")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("佐藤家 → 鈴木家")).toBeVisible({ timeout: 15_000 });
  });

  // フォーカス表示（:focus-visible の実描画）とSPのタップ領域は jsdom では確かめられないためブラウザで確認する（#1783）。
  test("@smoke @group-access 複数グループでは家計簿名から /group/select へ進み、利用中を文字で示し、キーボードと44pxのタップ領域で選べる", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/", { ensureGroup: false });
    const userId = await getCurrentClerkTokenIdentifier(page);
    const operations = await invitationGroupOperationsForPage(page, userId);
    await withInvitationTestGroups(operations, userId, async (createGroup) => {
      const targetGroupName = "切替先のとても長い家計簿名前です";
      const currentGroupName = "いまの家計";
      await createGroup(targetGroupName);
      // 後に作ったグループが利用中になる
      await createGroup(currentGroupName);
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "今週のダッシュボード" })).toBeVisible({
        timeout: 15_000,
      });

      const activeGroupLink = page.getByRole("link", {
        name: `家計簿：${currentGroupName}を切り替える`,
      });
      await expect(activeGroupLink).toBeVisible({ timeout: 15_000 });
      await expect(activeGroupLink).toHaveAttribute("href", "/group/select");
      await tabUntilFocused(page, activeGroupLink, { label: "activeGroupLink", maxPresses: 40 });
      await expect(activeGroupLink).toBeFocused();
      await expectVisibleFocusOutline(activeGroupLink);
      await page.keyboard.press("Enter");

      await expect(page).toHaveURL("/group/select", { timeout: 15_000 });
      await expect(page.getByRole("heading", { level: 1, name: "グループを選択" })).toBeVisible({
        timeout: 15_000,
      });

      // 利用中のグループは文字で示し、選択操作を出さない
      const activeItem = page.getByRole("listitem").filter({ hasText: currentGroupName });
      await expect(activeItem.getByText("利用中", { exact: true })).toBeVisible();
      await expect(activeItem.getByRole("button")).toHaveCount(0);

      // SPでは選択操作のタップ領域が44px以上で、横スクロールが出ない
      const selectButtons = page.getByRole("button", { name: "このグループを使う" });
      await expect(selectButtons.first()).toBeVisible();
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        for (const button of await selectButtons.all()) {
          await expectMinTapTarget(button);
        }
        await expectNoHorizontalOverflow(page);
      }

      // PC幅でも横スクロールが出ない
      await page.setViewportSize({ width: 1280, height: 800 });
      await expectNoHorizontalOverflow(page);

      // キーボードだけでグループを選べ、フォーカスが見える
      const targetButton = page
        .getByRole("listitem")
        .filter({ hasText: targetGroupName })
        .getByRole("button", { name: "このグループを使う" });
      await tabUntilFocused(page, targetButton, { label: "targetButton", maxPresses: 40 });
      await expect(targetButton).toBeFocused();
      await expectVisibleFocusOutline(targetButton);

      await page.keyboard.press("Enter");
      await expect(page).toHaveURL("/", { timeout: 15_000 });
      await expect(page.getByRole("heading", { name: "今週のダッシュボード" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        page.getByRole("link", { name: `家計簿：${targetGroupName}を切り替える` }),
      ).toBeVisible({ timeout: 15_000 });

      await page.setViewportSize({ width: 320, height: 844 });
      await page.goto("/weeks/current/input");
      await expect(page.getByRole("heading", { name: "入力", exact: true })).toBeVisible({
        timeout: 15_000,
      });
      const compactActiveGroupLink = page.getByRole("link", {
        name: `家計簿：${targetGroupName}を切り替える`,
      });
      await expect(compactActiveGroupLink).toBeVisible({ timeout: 15_000 });
      await expect(compactActiveGroupLink).toHaveAttribute("href", "/group/select");
      await expectMinTapTarget(compactActiveGroupLink);
      await expectNoHorizontalOverflow(page);
    });
  });

  test("@smoke @group-access member ロールでは招待管理と危険な操作を表示しない", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/settings");

    const currentUserId = await getCurrentClerkTokenIdentifier(page);
    currentUserIdForCleanup = currentUserId;
    await page.goto("about:blank");
    await setE2eGroupMemberRole(currentUserId, "member");

    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "グループ", level: 2 })).toBeVisible();
    await expandGroupManagement(page);
    await expect(page.getByRole("heading", { name: "グループ情報", level: 3 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "メンバー管理", level: 3 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "招待管理", level: 3 })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "管理操作ログ", level: 3 })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "危険な操作", level: 2 })).toHaveCount(0);
    await expect(page.getByText("招待と削除はオーナーのみ操作できます。")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "招待するメールアドレス" })).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "グループ名" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /をグループから外す/ })).toHaveCount(0);
    await expect(page.getByTestId("group-pending-invitation-list")).toHaveCount(0);
  });

  test("@smoke @group-access 招待URLは参加を保存せず、切替同意と受諾操作を待つ", async ({
    page,
  }, testInfo) => {
    await gotoAuthenticated(page, "/", { ensureGroup: false });
    const userId = await getCurrentClerkTokenIdentifier(page);
    const recipientEmail = process.env.E2E_CLERK_USER_EMAIL;
    if (!recipientEmail) throw new Error("E2E_CLERK_USER_EMAIL is not set");

    const operations = await invitationGroupOperationsForPage(page, userId);
    await withInvitationTestGroups(operations, userId, async (createGroup) => {
      try {
        await createGroup("招待先の家計");
        await page.goto("/");
        await expect(page.getByRole("heading", { name: "今週のダッシュボード" })).toBeVisible();
        const { token } = await seedPendingGroupInvitationForUser(userId, recipientEmail);

        await createGroup("切替前の家計");
        await page.goto("/");
        await expect(page.getByRole("heading", { name: "今週のダッシュボード" })).toBeVisible();
        const invitationPath = `/group/invitations/accept?token=${encodeURIComponent(token)}`;
        await page.goto(invitationPath);
        await expect(page.getByRole("heading", { name: "招待先の家計" })).toBeVisible();
        await expect(page.getByText(/「切替前の家計」から招待先に切り替わります/)).toBeVisible();
        const displayGroupButton = page.getByRole("button", { name: "このグループを表示する" });
        await expect(displayGroupButton).toBeDisabled();
        await expect(page.getByRole("img", { name: "Suzumemo スズメモ" })).toBeVisible();

        const originalViewport = page.viewportSize();
        for (const width of [390, 320]) {
          await page.setViewportSize({ width, height: 844 });
          await expect(page.getByRole("img", { name: "Suzumemo スズメモ" })).toBeVisible();
          await expect(displayGroupButton).toBeVisible();
          await expectMinTapTarget(displayGroupButton);
          await expectNoHorizontalOverflow(page);
        }
        if (originalViewport) await page.setViewportSize(originalViewport);

        await page.reload();
        await expect(displayGroupButton).toBeDisabled();

        await page.goto("/settings");
        await expandGroupManagement(page);
        await expect(page.getByRole("textbox", { name: "グループ名" })).toHaveValue("切替前の家計");

        await page.goto(invitationPath);
        await page.getByRole("checkbox", { name: "表示するグループの切り替えに同意する" }).check();
        await page.getByRole("button", { name: "このグループを表示する" }).click();
        await expect(page).toHaveURL("/");
        await page.goto("/settings");
        await expandGroupManagement(page);
        await expect(page.getByRole("textbox", { name: "グループ名" })).toHaveValue("招待先の家計");
        await expect(page.getByTestId("group-pending-invitation-list-empty")).toBeVisible();
      } catch (error) {
        try {
          await testInfo.attach("invitation-before-cleanup", {
            body: await page.screenshot(),
            contentType: "image/png",
          });
        } catch (evidenceError) {
          throw new AggregateError(
            [error, evidenceError],
            "Invitation E2E failure and screenshot failure",
          );
        }
        throw error;
      }
    });
  });

  test("@smoke @group-access 招待受諾の姓名入力はSPで44px・PCで36pxの高さを持つ", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoAuthenticated(page, "/__e2e__/group-invitation-profile-form");
    currentUserIdForCleanup = await getCurrentClerkTokenIdentifier(page);

    const firstNameInput = page.getByRole("textbox", { name: "名", exact: true });
    const lastNameInput = page.getByRole("textbox", { name: "姓", exact: true });
    await expect(firstNameInput).toBeVisible();
    await expect(lastNameInput).toBeVisible();

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expectInputRootHeight(firstNameInput, 44);
      await expectInputRootHeight(lastNameInput, 44);
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    await expectInputRootHeight(firstNameInput, 36);
    await expectInputRootHeight(lastNameInput, 36);
  });

  test("@smoke @group-access owner は pending 招待を確認ダイアログ経由で取り消せる", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/settings");

    const currentUserId = await getCurrentClerkTokenIdentifier(page);
    currentUserIdForCleanup = currentUserId;

    const invitationEmail = "e2e-cancel-pending@example.com";
    await seedPendingGroupInvitationForUser(currentUserId, invitationEmail);

    await page.reload();
    await expandGroupManagement(page);
    await expect(page.getByText(invitationEmail)).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: `${invitationEmail}への招待を取り消す` }).click();
    await expect(page.getByRole("heading", { name: "招待を取り消しますか？" })).toBeVisible();
    await page.getByRole("button", { name: "招待を取り消す" }).click();

    await expect(page.getByText("招待を取り消しました")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("group-pending-invitation-list-empty")).toHaveText(
      "送信済みの招待はありません。",
    );
  });

  test("@smoke @group-access owner はメンバー解除を確認ダイアログ経由で実行できる", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/settings");

    const currentUserId = await getCurrentClerkTokenIdentifier(page);
    currentUserIdForCleanup = currentUserId;

    const memberDisplayName = "E2E解除対象メンバー";
    const memberEmail = "e2e-removable-member@example.com";
    const { memberUserId } = await seedGroupMemberForUser(
      currentUserId,
      memberDisplayName,
      memberEmail,
    );
    seededMemberUserIdForCleanup = memberUserId;

    await page.reload();
    await expandGroupManagement(page);
    await expect(page.getByTestId("group-member-list").getByText(memberDisplayName)).toBeVisible({
      timeout: 15_000,
    });

    await expandDangerZone(page);
    await page.getByRole("button", { name: `${memberDisplayName}をグループから外す` }).click();
    await expect(
      page.getByRole("heading", { name: "メンバーをグループから外しますか？" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "グループから外す" }).click();

    await expect(page.getByText("メンバーをグループから外しました")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByTestId("member-management-section").getByText(memberDisplayName),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "メンバーをグループから外しますか？" }),
    ).toBeHidden();
    const auditLogSection = page.getByTestId("management-audit-log-section");
    const auditLogToggle = auditLogSection.getByRole("button", { name: "管理操作ログ" });
    await expect(
      auditLogToggle.or(auditLogSection.getByTestId("group-management-audit-log-list")),
    ).toBeVisible();
    if (await auditLogToggle.isVisible()) {
      await auditLogToggle.click();
      await expect(auditLogToggle).toHaveAttribute("aria-expanded", "true");
    }
    await expect(auditLogSection).toContainText(memberDisplayName);
  });

  test("@smoke @group-access owner はメンバーのロール変更を確認ダイアログ経由で実行できる", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/settings");

    const currentUserId = await getCurrentClerkTokenIdentifier(page);
    currentUserIdForCleanup = currentUserId;

    const memberDisplayName = "E2Eロール変更対象";
    const memberEmail = "e2e-role-change-member@example.com";
    const { memberUserId } = await seedGroupMemberForUser(
      currentUserId,
      memberDisplayName,
      memberEmail,
    );
    seededMemberUserIdForCleanup = memberUserId;

    await page.reload();
    await expandGroupManagement(page);
    await expect(page.getByTestId("group-member-list").getByText(memberDisplayName)).toBeVisible({
      timeout: 15_000,
    });

    const roleSelect = page.getByTestId(`group-member-role-select-${memberUserId}`);
    await roleSelect.getByRole("combobox").click();
    await page.locator('[role="listbox"] [data-value="owner"]').click();

    await expect(
      page.getByRole("heading", { name: "メンバーのロールを変更しますか？" }),
    ).toBeVisible();
    await expect(page.getByText("「メンバー」から「オーナー」")).toBeVisible();
    await page.getByRole("button", { name: "ロールを変更する" }).click();

    await expect(page.getByText("メンバーのロールを変更しました")).toBeVisible({
      timeout: 15_000,
    });
    await expect(roleSelect.getByRole("combobox")).toHaveText("オーナー");
    await expect(page.getByTestId("management-audit-log-section")).toContainText(
      "メンバーのロールを変更",
    );
    await expect(page.getByTestId("management-audit-log-section")).toContainText(
      "メンバー → オーナー",
    );

    await roleSelect.getByRole("combobox").click();
    await page.locator('[role="listbox"] [data-value="member"]').click();

    await expect(
      page.getByRole("heading", { name: "メンバーのロールを変更しますか？" }),
    ).toBeVisible();
    await expect(page.getByText("「オーナー」から「メンバー」")).toBeVisible();
    await page.getByRole("button", { name: "ロールを変更する" }).click();

    await expect(page.getByText("メンバーのロールを変更しました")).toBeVisible({
      timeout: 15_000,
    });
    await expect(roleSelect.getByRole("combobox")).toHaveText("メンバー");
    await expect(page.getByTestId("management-audit-log-section")).toContainText(
      "オーナー → メンバー",
    );
  });

  test("@smoke @group-access owner はオーナー権限譲渡を確認ダイアログ経由で実行できる", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/settings");

    const currentUserId = await getCurrentClerkTokenIdentifier(page);
    currentUserIdForCleanup = currentUserId;

    const memberDisplayName = "E2E譲渡先";
    const memberEmail = "e2e-transfer-target@example.com";
    const { memberUserId } = await seedGroupMemberForUser(
      currentUserId,
      memberDisplayName,
      memberEmail,
    );
    seededMemberUserIdForCleanup = memberUserId;

    await page.reload();
    await expandGroupManagement(page);
    await expect(page.getByTestId("group-member-list").getByText(memberDisplayName)).toBeVisible({
      timeout: 15_000,
    });

    await expandDangerZone(page);
    await page.getByTestId("ownership-transfer-target-select").getByRole("combobox").click();
    await page.getByRole("option", { name: memberDisplayName }).click();
    await page.getByTestId("ownership-transfer-request-button").click();

    await expect(page.getByRole("heading", { name: "オーナー権限を譲渡しますか？" })).toBeVisible();
    await expect(page.getByText(/譲渡先: E2E譲渡先/)).toBeVisible();
    await expect(page.getByText(/譲渡後のあなたのロール: メンバー/)).toBeVisible();
    await page.getByRole("button", { name: "オーナー権限を譲渡する" }).click();

    await expect(page.getByText("オーナー権限を譲渡しました")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("danger-zone-section")).toHaveCount(0);
    await expect(page.getByText("メンバー", { exact: true }).first()).toBeVisible();
  });

  test("@smoke @group-access owner はグループ削除を確認ダイアログ経由で実行できる", async ({
    page,
  }) => {
    await gotoAuthenticated(page, "/settings");

    const currentUserId = await getCurrentClerkTokenIdentifier(page);
    currentUserIdForCleanup = currentUserId;

    await expandDangerZone(page);
    await page.getByTestId("delete-group-request-button").click();

    await expect(page.getByRole("heading", { name: "グループを削除しますか？" })).toBeVisible();
    await expect(page.getByText(/削除対象:/)).toBeVisible();
    await expect(page.getByText(/users と Clerk アカウントは削除されません/)).toBeVisible();
    await expect(page.getByText(/実行後すぐに利用できなくなります/)).toBeVisible();
    await expect(page.getByRole("button", { name: "削除を開始する" })).toBeDisabled();

    await expect(page.getByTestId("delete-group-target-name")).toBeVisible({ timeout: 15_000 });
    const deletionTargetText = await page.getByTestId("delete-group-target-name").textContent();
    const groupName = deletionTargetText?.replace(/^削除対象:\s*/, "").trim() ?? "";
    await page.getByRole("textbox", { name: "確認用グループ名" }).fill(groupName);
    await page.getByRole("button", { name: "削除を開始する" }).click();

    await expect(page).toHaveURL(/\/group\/delete\/status\//, { timeout: 15_000 });
    await expect(
      page
        .getByRole("heading", {
          name: /グループの削除を受け付けました|グループを削除しています|グループの削除を自動で再試行します|グループの削除が完了しました/,
        })
        .first(),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "グループの削除が完了しました" })).toBeVisible({
      timeout: 60_000,
    });
    const nextButton = page.getByRole("button", {
      name: /^(グループ選択へ進む|新しいグループを作成する)$/,
    });
    await expect(nextButton).toBeEnabled({ timeout: 15_000 });
    await expect(page.getByRole("button")).toHaveCount(1);

    // SPでは完了後の導線が44px以上で、PC/SPのどちらでも横スクロールが出ない
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expectMinTapTarget(nextButton);
      await expectNoHorizontalOverflow(page);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await expectNoHorizontalOverflow(page);

    // キーボードだけで完了後の導線へ移れ、フォーカスが見える
    await tabUntilFocused(page, nextButton, { label: "nextButton", maxPresses: 20 });
    await expect(nextButton).toBeFocused();
    await expectVisibleFocusOutline(nextButton);

    await expectNoTransitionWhenReducedMotion(page, [nextButton]);
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(/\/group\/(setup|select)/, { timeout: 15_000 });
    if (page.url().includes("/group/setup")) {
      await expect(
        page.getByRole("heading", { level: 1, name: "グループを作成", exact: true }),
      ).toBeVisible({
        timeout: 15_000,
      });
    } else {
      await expect(page.getByRole("heading", { name: "グループを選択" })).toBeVisible({
        timeout: 15_000,
      });
    }
  });
});
