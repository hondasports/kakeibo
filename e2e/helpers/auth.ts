import { clerk, setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, type Page } from "@playwright/test";

type GotoAuthenticatedOptions = {
  ensureGroup?: boolean;
};

/**
 * 未認証状態で保護パスを直接開くテスト用の Clerk ボット検出バイパス。
 * 背景と Testing Token の詳細は `docs/environment-variables.md` の「E2E 認証」を参照。
 *
 * ローカルでシークレット未提供のまま実行するテストを落とさないため、
 * `CLERK_TESTING_TOKEN` が未設定でも例外にせず何もしない。
 */
export async function bypassClerkBotDetection(page: Page): Promise<void> {
  if (!process.env.CLERK_TESTING_TOKEN) return;
  await setupClerkTestingToken({ page });
}

/**
 * テストユーザーでサインインして指定パスへ遷移する E2E 認証ヘルパー。
 * 認証方式と必要な環境変数の詳細は `docs/environment-variables.md` の「E2E 認証」を参照。
 *
 * @param page - Playwright の Page オブジェクト
 * @param path - サインイン後に遷移するパス（デフォルト: '/'）
 * @param options.ensureGroup - true の場合、未所属ならE2E用グループを作成してから遷移する
 */
export async function gotoAuthenticated(
  page: Page,
  path = "/",
  options: GotoAuthenticatedOptions = {},
) {
  const { ensureGroup = true } = options;
  const email = process.env.E2E_CLERK_USER_EMAIL;
  if (!email) throw new Error("E2E_CLERK_USER_EMAIL is not set");

  // clerk.signIn は window.Clerk のロードを待つため、事前に page.goto が必要
  await page.goto("/");
  await clerk.signIn({ page, signInParams: { strategy: "email_code", identifier: email } });
  if (ensureGroup) {
    await ensureE2eGroup(page);
  }
  if (path !== "/") await page.goto(path);
}

export async function getCurrentClerkTokenIdentifier(page: Page): Promise<string> {
  let token: string | null = null;
  await expect
    .poll(
      async () => {
        token = (await page.evaluate(async () => {
          const clerk = (
            window as Window & {
              Clerk?: { session?: { getToken?: () => Promise<string | null> } };
            }
          ).Clerk;
          return clerk?.session?.getToken ? await clerk.session.getToken() : null;
        })) as string | null;
        return token !== null;
      },
      { timeout: 15_000, message: "current Clerk token is not available" },
    )
    .toBe(true);

  const resolvedToken = token as string | null;
  if (!resolvedToken) {
    throw new Error("current Clerk token is not available");
  }

  const payloadPart = resolvedToken.split(".")[1];
  if (!payloadPart) {
    throw new Error("invalid Clerk token");
  }

  const payloadJson = Buffer.from(payloadPart, "base64url").toString("utf8");
  const payload = JSON.parse(payloadJson) as { iss?: string; sub?: string };
  if (!payload.iss || !payload.sub) {
    throw new Error("Clerk token is missing iss or sub");
  }

  return `${payload.iss}|${payload.sub}`;
}

async function ensureE2eGroup(page: Page) {
  await page.goto("/");

  const setupHeading = page.getByRole("heading", { level: 1, name: "グループを作成", exact: true });
  const dashboardHeading = page.getByRole("heading", {
    level: 1,
    name: "今週のダッシュボード",
  });

  const destination = await Promise.any([
    dashboardHeading.waitFor({ state: "visible", timeout: 30_000 }).then(() => "dashboard"),
    setupHeading.waitFor({ state: "visible", timeout: 30_000 }).then(() => "setup"),
  ]);

  if (destination === "dashboard") {
    return;
  }

  await page.getByRole("textbox", { name: "グループ名" }).fill("E2E家計グループ");
  await page.getByRole("button", { name: "グループを作成" }).click();
  // グループ作成後は最初の1件の画面へ進む。呼び出し側はダッシュボードを前提にするため戻す
  await page
    .getByRole("heading", { level: 1, name: "今日の1件" })
    .waitFor({ state: "visible", timeout: 15_000 });
  await page.goto("/");
  await dashboardHeading.waitFor({ state: "visible", timeout: 15_000 });
}
