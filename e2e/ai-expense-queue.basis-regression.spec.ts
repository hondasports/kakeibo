import { expect, test } from "@playwright/test";
import { gotoAuthenticated, getCurrentClerkTokenIdentifier } from "./helpers/auth";
import { seedTaxReviewDraftByUser } from "./helpers/seed";
import {
  cleanupAiExpenseQueueByUser,
  cleanupE2eExpenseEntriesByUser,
  cleanupTestCategoriesByUser,
} from "./helpers/cleanup";
import { expandDetailsIfClosed } from "./helpers/receiptQueue";

// 税抜明細と税込対象額の数値パターン（264円/税19円を含む）は lib/domain/receipt/tax の
// unit / golden / invariants テストが検証するため、E2E は代表1ケース（basis890）のUI結合だけを残す。
const receipt = {
  receiptCase: "basis890",
  paidYen: 436,
  taxYen: 32,
  amounts: ["98", "138", "168"],
} as const;

test(`@smoke #890 税抜補正・再保存・自動登録で税込${receipt.paidYen}円と印字税額を維持する`, async ({
  page,
}) => {
  test.setTimeout(120_000);
  await gotoAuthenticated(page, "/weeks/current/input");
  const userId = await getCurrentClerkTokenIdentifier(page);
  await cleanupAiExpenseQueueByUser(userId);
  await cleanupE2eExpenseEntriesByUser(userId);
  try {
    await seedTaxReviewDraftByUser(userId, receipt.receiptCase);
    await page.reload();
    const row = page
      .locator(".ai-expense-queue-item")
      .filter({ hasText: `E2E税基準確認店${receipt.paidYen}` });
    await row.getByRole("button", { name: "確認する", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "下書き確認" });
    // Issue #1766: 完全に解決した状態で保存すると自動登録され再オープンできない。
    // 永続化の検証が必要なため、商品3の補正を残して一度保存し、確認待ちに留める。
    for (const name of ["商品1", "商品2"]) {
      const detail = dialog.locator("details").filter({ hasText: name }).first();
      await expandDetailsIfClosed(detail);
      await detail.getByRole("combobox", { name: name + "の表示価格", exact: true }).click();
      await page.getByRole("option", { name: "税抜", exact: true }).click();
    }
    // 商品3だけ税込のままなので、この時点では税込・税抜の不一致 1件が出る。
    await expect(dialog.getByRole("region", { name: "確認件数" })).toContainText(
      "税込・税抜の不一致 1件",
    );
    await dialog.getByRole("button", { name: "下書きを保存", exact: true }).click();
    await expect(dialog).toBeHidden();

    // リロード後も商品1・商品2の税抜と金額がサーバーに永続化されていることを確認する。
    await page.reload();
    await row.getByRole("button", { name: "確認する", exact: true }).click();
    for (const [index, amount] of receipt.amounts.slice(0, 2).entries()) {
      const name = `商品${index + 1}`;
      const detail = dialog.locator("details").filter({ hasText: name }).first();
      await expandDetailsIfClosed(detail);
      await expect(
        detail.getByRole("combobox", { name: name + "の表示価格", exact: true }),
      ).toHaveText("税抜");
      await expect(detail.getByLabel("レシートの金額", { exact: true })).toHaveValue(amount);
    }

    // 商品3を確認して完全に解決し、登録額の算定と印字税額の根拠を保存前に検証する。
    const third = dialog.locator("details").filter({ hasText: "商品3" }).first();
    await expandDetailsIfClosed(third);
    await third.getByRole("combobox", { name: "商品3の表示価格", exact: true }).click();
    await page.getByRole("option", { name: "税抜", exact: true }).click();
    const matched = dialog
      .getByRole("region", { name: "全体の確認状態" })
      .getByText("金額は一致しています");
    await expect(matched).toBeVisible();
    await expect(dialog.getByText("比較不能", { exact: true })).toHaveCount(0);
    let registeredTotalYen = 0;
    for (const [index, amount] of receipt.amounts.entries()) {
      const name = `商品${index + 1}`;
      const detail = dialog.locator("details").filter({ hasText: name }).first();
      await expandDetailsIfClosed(detail);
      await expect(
        detail.getByRole("combobox", { name: name + "の表示価格", exact: true }),
      ).toHaveText("税抜");
      await expect(detail.getByLabel("レシートの金額", { exact: true })).toHaveValue(amount);
      const registeredAmount = await detail.getByText(/^登録額:/).textContent();
      const match = /登録額:\s*([\d,]+)円/.exec(registeredAmount ?? "");
      expect(match).not.toBeNull();
      registeredTotalYen += Number(match![1].replaceAll(",", ""));
    }
    expect(registeredTotalYen).toBe(receipt.paidYen);
    expect(
      registeredTotalYen - receipt.amounts.reduce((sum, amount) => sum + Number(amount), 0),
    ).toBe(receipt.taxYen);
    const reference = dialog.locator("details").filter({ hasText: "読み取り原文（参考）" }).first();
    await expandDetailsIfClosed(reference);
    const taxSummary = reference.locator('[aria-label="税率別集計"]');
    await expect(taxSummary).toHaveCount(0);
    await expect(reference.getByRole("list", { name: "OCR原文" })).toContainText(
      `税率8%対象額${receipt.paidYen}円`,
    );
    await expect(reference.getByRole("list", { name: "OCR原文" })).toContainText(
      `内消費税等8% ${receipt.taxYen}円`,
    );
    // Issue #1766: 内容が確定した下書きは保存と同時にサーバー側で自動登録される。
    await dialog.getByRole("button", { name: "この内容で保存", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText("登録済み", { timeout: 20_000 });
    await expect(row).toContainText(`${receipt.paidYen}円`);
  } finally {
    await cleanupAiExpenseQueueByUser(userId);
    await cleanupE2eExpenseEntriesByUser(userId);
    await cleanupTestCategoriesByUser(userId);
  }
});
