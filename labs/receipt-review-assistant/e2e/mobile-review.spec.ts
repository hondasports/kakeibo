import { expect, test } from "@playwright/test";

test("@lab @mobile スマホ幅で質問を確認して回答を送れる", async ({ page }) => {
  await page.goto("/");
  const loadFixture = page.getByTestId("review-load-fixture");
  await expect(loadFixture).toBeEnabled();
  await loadFixture.click();

  const form = page.getByTestId("receipt-review-form");
  const chat = page.getByTestId("review-chat-panel");
  const question = page.getByTestId("review-question");
  const category = page.getByTestId("review-category-detergent-02");
  const input = page.getByTestId("review-chat-input");
  const send = page.getByTestId("review-send");

  await expect(form).toBeVisible();
  await expect(chat).toBeVisible();
  await expect(question).toBeVisible();
  await expect(input).toBeVisible();
  await expect(send).toBeDisabled();

  await input.fill("そう。あとパンは食費で、朝ごはん用とメモして");
  await expect(send).toBeEnabled();
  await expect(input).toBeFocused();
  const inputBounds = await input.boundingBox();
  const viewportWidth = await page.evaluate(() => window.innerWidth);
  expect(inputBounds).not.toBeNull();
  expect(inputBounds!.x).toBeGreaterThanOrEqual(0);
  expect(inputBounds!.x + inputBounds!.width).toBeLessThanOrEqual(viewportWidth + 1);

  await send.click();
  await expect(category).toHaveValue("household");
  await expect(page.getByTestId("review-category-bread-03")).toHaveValue("food");
  await expect(page.getByTestId("review-memo-bread-03")).toHaveValue("朝ごはん用");
  await expect(page.getByTestId("review-undo")).toBeEnabled();
  await page.getByTestId("review-history-toggle").click();
  await expect(page.getByTestId("review-history")).toBeVisible();
  await page.getByTestId("review-history-toggle").click();
  await page.getByTestId("review-chat-toggle").click();
  await expect(input).toBeHidden();
  await page.getByTestId("review-chat-toggle").click();
  await expect(input).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
    .toBe(true);
});
