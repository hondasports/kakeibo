import { expect, test } from "@playwright/test";

test("@lab @registration 登録可能な最新下書きだけをLab内で疑似登録できる", async ({ page }) => {
  await page.goto("/");
  const loadFixture = page.getByTestId("review-load-fixture");
  await expect(loadFixture).toBeEnabled();
  await loadFixture.click();
  await expect(page.getByTestId("review-question")).toBeVisible();

  await page.getByTestId("review-chat-input").fill("そう。あとパンは食費で、朝ごはん用とメモして");
  await page.getByTestId("review-send").click();
  await expect(page.getByTestId("review-category-detergent-02")).toHaveValue("household");
  await expect(page.getByTestId("review-category-bread-03")).toHaveValue("food");
  await expect(page.getByTestId("review-memo-bread-03")).toHaveValue("朝ごはん用");

  // Explicitly correct the printed paid total and missing shop name; no value
  // is inferred by the test flow.
  const question = page.getByTestId("review-question");
  await expect(question).toContainText(
    "明細の合計は¥1,790、支払額は¥1,800です。¥10の差があるため、支払額を確認してください。",
  );
  const total = page.getByTestId("review-total-input");
  await total.fill("1790");
  await total.press("Tab");
  await expect(total).toHaveValue("1790");
  await expect(question).toContainText("登録に必要な項目が不足しています。");
  const shop = page.getByLabel("店名・内容");
  await shop.fill("架空ストア");
  await shop.press("Tab");
  await expect(question).toBeVisible();
  const confirmMultipleCategories = page.getByTestId("review-confirm-multiple-categories");
  await expect(confirmMultipleCategories).toBeVisible();
  await confirmMultipleCategories.click();
  await expect(page.getByTestId("review-ready-note")).toBeVisible();

  const register = page.getByTestId("review-register");
  await expect(register).toBeEnabled();

  const history = page.getByTestId("review-chat-history");
  const assistantMessages = history.locator(".message.assistant");
  const assistantMessageCount = await assistantMessages.count();
  await page.getByTestId("review-chat-input").fill("登録して");
  await page.getByTestId("review-send").click();
  await expect(history).toContainText("登録して");
  await expect(assistantMessages).toHaveCount(assistantMessageCount + 1);
  await expect(page.getByTestId("review-assistant-thinking")).toHaveCount(0);
  await expect(page.getByTestId("review-chat-panel")).not.toContainText("返事を考えています…");
  await expect(register).toHaveText("この内容で登録する");
  await expect(
    page.getByText(
      "このレシートはLab内で試作登録されました。家計簿の通常データには保存されません。",
    ),
  ).toHaveCount(0);

  const registrationConfirmation = page.getByTestId("review-registration-confirmation");
  await expect(registrationConfirmation).toBeVisible();
  await expect(registrationConfirmation).toContainText("架空ストア");
  await expect(registrationConfirmation).toContainText("1,790");
  await expect(registrationConfirmation).toContainText("朝ごはん用");
  const confirmRegistration = page.getByTestId("review-confirm-registration");
  await expect(confirmRegistration).toBeEnabled();
  await confirmRegistration.click();

  await expect(register).toHaveText("試作登録済み");
  await expect(register).toBeDisabled();
  await expect(page.getByRole("status")).toContainText("Lab内で試作登録されました");

  await page.reload();
  await expect(page.getByTestId("receipt-review-form")).toBeVisible();
  await expect(page.getByTestId("review-category-detergent-02")).toHaveValue("household");
  await expect(page.getByTestId("review-category-bread-03")).toHaveValue("food");
  await expect(page.getByTestId("review-memo-bread-03")).toHaveValue("朝ごはん用");
  await expect(page.getByTestId("review-total-input")).toHaveValue("1790");
  await expect(page.getByLabel("店名・内容")).toHaveValue("架空ストア");
  await expect(page.getByRole("status")).toContainText("Lab内で試作登録されました");
});
