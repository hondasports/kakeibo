import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { getTodayDateStringInJapan } from "../lib/domain/common/date";
import { gotoAuthenticated } from "./helpers/auth";
import { cleanupE2eExpenseEntries } from "./helpers/cleanup";
import { saveExpense } from "./helpers/expenseEntry";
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
  if (!box) {
    throw new Error("タップ対象の描画範囲を取得できません");
  }
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(viewportWidth + 1);
}

async function tabToTarget(page: Page, locator: Locator, targetName: string, maxPresses = 8) {
  let reached = false;
  for (let pressCount = 0; pressCount < maxPresses; pressCount += 1) {
    await page.keyboard.press("Tab");
    reached = await locator.evaluate((element) => element === document.activeElement);
    if (reached) break;
  }
  expect(reached, `${targetName}へTabキー${maxPresses}回以内に到達できませんでした`).toBe(true);
}

// Issue #1559: ブラウザのダウンロードに固有の動作なのでE2Eで確認する。
// 明細の登録と後始末は既存helper（auth・expenseEntry・cleanup）の経路だけを使う。
test("@smoke 登録した明細が /export からCSVとしてダウンロードされ、内容に含まれる", async ({
  page,
}) => {
  await gotoAuthenticated(page, "/weeks/current/input");
  await cleanupE2eExpenseEntries({ page });
  try {
    // 入力フォームの既定日付はJST基準の今日だが、JSTの0時をまたぐと
    // テスト側であらかじめ計算した期待値とずれうるため、
    // 既存specと同じ週日選択UIの操作で日付を明示してから保存する。
    // 選択した日付を書き出し期間（開始日・終了日ともにその日付）と
    // 日付列の期待に共通で使う。
    const entryDate = getTodayDateStringInJapan();
    const entryMonth = Number(entryDate.slice(5, 7));
    const entryDay = Number(entryDate.slice(8, 10));
    await page
      .getByRole("listbox", { name: "週内の日付候補" })
      .getByRole("option", { name: new RegExp(` ${entryMonth}/${entryDay}( 選択中)?$`) })
      .click();
    await saveExpense(page, "E2E書き出し確認店", "4321");

    await page.goto("/export");
    await expect(page.getByRole("heading", { name: "データの書き出し" })).toBeVisible();
    await page.getByLabel("開始日").fill(entryDate);
    await page.getByLabel("終了日").fill(entryDate);

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "CSVをダウンロード" }).click();
    const download = await downloadPromise;

    // ファイル名は入れた期間と一致する
    const expectedFileName = `suzumemo-export-${entryDate.replaceAll("-", "")}-${entryDate.replaceAll("-", "")}.csv`;
    expect(download.suggestedFilename()).toBe(expectedFileName);

    const path = await download.path();
    const content = await readFile(path, "utf-8");
    // BOM付きUTF-8（Excelでの文字化け防止）
    expect(content.charCodeAt(0)).toBe(0xfeff);
    const body = content.slice(1);
    // buildExportCsv の実際の出力（CRLF連結・末尾改行なし）どおりであることを検査する。
    // 空行を取り除いてから検査すると先頭の空行を見逃すため、取り除かない。
    const lines = body.split("\r\n");
    // 区切りはCRLFのみ（行内にLFやCRが残らない）で、空行が無い（=末尾改行も無い）
    expect(lines.every((line) => !line.includes("\n") && !line.includes("\r"))).toBe(true);
    expect(lines.every((line) => line !== "")).toBe(true);
    expect(lines[0]).toBe("日付,種別,タイトル,カテゴリ,金額,メモ");

    // 店名にカンマ・引用符は含まれないので列の分割は単純でよい。
    // 店名の行は1件だけのはず。
    const rows = lines.slice(1).filter((line) => line.includes("E2E書き出し確認店"));
    expect(rows).toHaveLength(1);
    const columns = rows[0].split(",");
    expect(columns).toHaveLength(6);
    expect(columns[0]).toBe(entryDate);
    expect(columns[1]).toBe("支出");
    expect(columns[2]).toBe("E2E書き出し確認店");
    expect(columns[3]).not.toBe("");
    expect(columns[4]).toBe("4321");
    expect(columns[5]).toBe("");
  } finally {
    await cleanupE2eExpenseEntries({ page });
  }
});

// Issue #1781: 表示幅とフォーカス表示は実ブラウザでないと確かめられない。
test("@smoke [Issue #1781] /exportはSP幅で横スクロールせず、キーボード操作と44pxのタップ領域を保つ", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoAuthenticated(page, "/export");
  await expect(page.getByRole("heading", { name: "データの書き出し", level: 1 })).toBeVisible();

  const startInput = page.getByLabel("開始日");
  const endInput = page.getByLabel("終了日");
  const entryTypeSelect = page.getByRole("combobox", { name: "対象データ" });
  const downloadButton = page.getByRole("button", { name: "CSVをダウンロード" });
  const settingsLink = page.getByRole("link", { name: "設定へ戻る" });

  await startInput.focus();
  await expect(startInput).toBeFocused();
  await expectVisibleFocusRing(startInput, "input-root");
  await tabToTarget(page, endInput, "終了日");
  await expect(endInput).toBeFocused();
  await expectVisibleFocusRing(endInput, "input-root");
  await tabToTarget(page, entryTypeSelect, "対象データ");
  await expect(entryTypeSelect).toBeFocused();
  await expectVisibleFocusRing(entryTypeSelect, "input-root");
  await tabToTarget(page, downloadButton, "CSVをダウンロード");
  await expect(downloadButton).toBeFocused();
  await expectVisibleFocusRing(downloadButton, "self");
  await tabToTarget(page, settingsLink, "設定へ戻る");
  await expect(settingsLink).toBeFocused();
  await expectVisibleFocusRing(settingsLink, "self");

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await expectNoHorizontalOverflow(page);
    for (const target of [startInput, endInput, entryTypeSelect, downloadButton, settingsLink]) {
      await expectTapTargetInsideViewport(target, viewport.width);
    }
  }
});
