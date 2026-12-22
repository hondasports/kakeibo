import { expect, type Locator, type Page } from "@playwright/test";

/** SP のタップ領域の下限（designTokens.size.buttonMinHeightSp と同じ 44px）。 */
export const MIN_TAP_TARGET_PX = 44;

/**
 * 対象にフォーカスが来るまで Tab を押す。押す前にも確かめるので、すでにフォーカスがあれば押さない。
 * `maxPresses` 回押しても届かなければ失敗する。
 */
export async function tabUntilFocused(
  page: Page,
  locator: Locator,
  { label, maxPresses = 20 }: { label: string; maxPresses?: number },
): Promise<void> {
  const isFocused = () => locator.evaluate((element) => element === document.activeElement);
  let reached = await isFocused();
  for (let pressCount = 0; !reached && pressCount < maxPresses; pressCount += 1) {
    await page.keyboard.press("Tab");
    reached = await isFocused();
  }
  expect(reached, `${label}へTabキー${maxPresses}回以内に到達できませんでした`).toBe(true);
}

/**
 * フォーカスの輪郭が見えている（outline-style が none でなく、太さが0より大きい）ことを確かめる。
 * `measure: "input-root"` は入力欄の外枠（.MuiInputBase-root）の輪郭を見る。
 */
export async function expectVisibleFocusOutline(
  locator: Locator,
  { measure = "self" }: { measure?: "self" | "input-root" } = {},
): Promise<void> {
  // 見えていれば "visible"、見えていなければ実際の値を返し、失敗時に値が分かるようにする
  await expect
    .poll(() =>
      locator.evaluate((element, measureTarget) => {
        const target =
          measureTarget === "input-root" ? element.closest(".MuiInputBase-root") : element;
        if (!target) return "測る要素がありません";
        const { outlineStyle, outlineWidth } = getComputedStyle(target);
        return outlineStyle !== "none" && Number.parseFloat(outlineWidth) > 0
          ? "visible"
          : `outline: ${outlineStyle} ${outlineWidth}`;
      }, measure),
    )
    .toBe("visible");
}

/** Suzumemo標準の `2px solid` かつ透明でないフォーカス輪郭であることを確かめる。 */
export async function expectStandardFocusOutline(locator: Locator): Promise<void> {
  await expect(locator).toHaveCSS("outline-style", "solid");
  await expect(locator).toHaveCSS("outline-width", "2px");
  const outlineColor = await locator.evaluate((element) => getComputedStyle(element).outlineColor);
  expect(outlineColor).not.toBe("rgba(0, 0, 0, 0)");
}

/**
 * 動きを減らす設定（prefers-reduced-motion: reduce）で、対象の transition が全て 0s になることを確かめる。
 * 確かめたあとは設定を元（no-preference）に戻す。
 */
export async function expectNoTransitionWhenReducedMotion(
  page: Page,
  locators: Locator[],
): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const locator of locators) {
    const durations = await locator.evaluate((element) =>
      getComputedStyle(element)
        .transitionDuration.split(",")
        .map((value) => value.trim()),
    );
    expect(durations.every((duration) => duration === "0s")).toBe(true);
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

/**
 * タップ領域の高さ（`width: true` なら幅も）が 44px 以上であることを確かめる。
 * 描画範囲が取れないときも失敗にする。
 */
export async function expectMinTapTarget(
  locator: Locator,
  { width = false }: { width?: boolean } = {},
): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, "タップ対象の描画範囲を取得できません").not.toBeNull();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TAP_TARGET_PX);
  if (width) {
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(MIN_TAP_TARGET_PX);
  }
}

/** タップ領域が44px以上で、viewport内に水平方向へ収まることを確かめる。 */
export async function expectTapTargetInsideViewport(
  locator: Locator,
  viewportWidth: number,
  { width = false }: { width?: boolean } = {},
): Promise<void> {
  await expectMinTapTarget(locator, { width });
  const box = await locator.boundingBox();
  if (!box) throw new Error("タップ対象の描画範囲を取得できません");
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(viewportWidth + 1);
}

/** 入力欄の外枠（.MuiInputBase-root）の高さが期待値になることを確かめる。 */
export async function expectInputRootHeight(
  locator: Locator,
  expectedHeightPx: number,
): Promise<void> {
  const height = await locator.evaluate((element) => {
    const root = element.closest(".MuiInputBase-root");
    return root ? root.getBoundingClientRect().height : null;
  });
  expect(height, "入力欄の外枠を取得できません").not.toBeNull();
  expect(height).toBeCloseTo(expectedHeightPx, 0);
}
