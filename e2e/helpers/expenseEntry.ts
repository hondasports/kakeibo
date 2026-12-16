import { expect, type Page } from "@playwright/test";

type SaveExpenseOptions = {
  categoryName?: string;
  date?: string;
  /** メモ欄に入力する値。指定した場合は金額入力後・カテゴリ選択前に入力する */
  memo?: string;
  /** 店舗名クリア（=保存完了）の待機タイムアウト。デフォルト 10,000ms */
  clearTimeout?: number;
};

/**
 * 手入力フォームで支出を1件保存する。
 * 店舗名・合計金額（・任意でメモ）を入力し、指定カテゴリ（省略時は先頭）を選んで
 * 「保存する」を押し、店舗名がクリアされる（=保存完了）まで待つ。
 */
export async function saveExpense(
  page: Page,
  shopName: string,
  amount: string,
  options: SaveExpenseOptions = {},
) {
  if (options.date !== undefined) {
    const [, month, day] = options.date.split("-").map(Number);
    await page
      .getByRole("listbox", { name: "週内の日付候補" })
      .getByRole("option", { name: new RegExp(`曜日 ${month}/${day}(?: 選択中)?$`) })
      .click();
  }
  await page.getByLabel("店舗名 / 支払先").fill(shopName);
  await page.getByLabel("合計金額").fill(amount);
  if (options.memo !== undefined) {
    await page.getByLabel("メモ").fill(options.memo);
  }
  const categories = page.getByRole("listbox", { name: "カテゴリ候補" });
  const category = options.categoryName
    ? categories.getByText(options.categoryName, { exact: true })
    : categories.getByRole("option").first();
  await category.click();
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByLabel("店舗名 / 支払先")).toHaveValue("", {
    timeout: options.clearTimeout ?? 10_000,
  });
}
