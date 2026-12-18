import { expect, type Locator } from "@playwright/test";

export async function expectLocatorInsideViewport(locator: Locator) {
  await expect
    .poll(
      async () =>
        locator.evaluate((target) => {
          const rect = target.getBoundingClientRect();
          return Math.ceil(rect.right - window.innerWidth);
        }),
      { timeout: 5000 },
    )
    .toBeLessThanOrEqual(0);
}

export async function expectLocatorLeftInsideViewport(locator: Locator) {
  await expect
    .poll(
      async () =>
        locator.evaluate((target) => {
          const rect = target.getBoundingClientRect();
          return Math.floor(rect.left);
        }),
      { timeout: 5000 },
    )
    .toBeGreaterThanOrEqual(0);
}

export async function expectLocatorInsideContainer(locator: Locator, container: Locator) {
  await expect
    .poll(
      async () => {
        const targetRect = await locator.evaluate((target) => {
          const rect = target.getBoundingClientRect();
          return { right: rect.right };
        });
        const containerRect = await container.evaluate((target) => {
          let box: Element | null = target;
          let rect = box.getBoundingClientRect();
          while (box.parentElement && rect.width === 0 && rect.height === 0) {
            box = box.parentElement;
            rect = box.getBoundingClientRect();
          }
          return { right: rect.right };
        });
        return Math.ceil(targetRect.right - containerRect.right);
      },
      { timeout: 5000 },
    )
    .toBeLessThanOrEqual(0);
}

/** 要素の内容が自身のpadding boxからはみ出さないことを確かめる（scrollWidth <= clientWidth） */
export async function expectNoContentOverflow(locator: Locator) {
  await expect
    .poll(async () => locator.evaluate((target) => target.scrollWidth - target.clientWidth), {
      timeout: 5000,
    })
    .toBeLessThanOrEqual(0);
}

export async function expectNoHorizontalOverflow(page: import("@playwright/test").Page) {
  // viewport切替直後はPageTransitionのslideが残り一瞬はみ出すため、収束するまで待つ。
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const root = document.documentElement;
          return root.scrollWidth > root.clientWidth + 1;
        }),
      { timeout: 5000 },
    )
    .toBe(false);
}

/**
 * 行の中の2つの要素（金額セルと操作ボタン群など）の描画範囲が重ならないことを確かめる。
 * 操作ボタンが列幅を超えると、右寄せのまま左へはみ出して金額の上に描かれる（Issue #1602）。
 */
export async function expectNoOverlapWithin(
  row: Locator,
  firstSelector: string,
  secondSelector: string,
) {
  await expect
    .poll(
      async () =>
        row.evaluate(
          (target, selectors) => {
            const first = target.querySelector(selectors.first);
            const second = target.querySelector(selectors.second);
            if (!first || !second) return `missing: ${first ? selectors.second : selectors.first}`;
            const a = first.getBoundingClientRect();
            const b = second.getBoundingClientRect();
            const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            return overlapX > 0.5 && overlapY > 0.5 ? `overlap ${Math.round(overlapX)}px` : "clear";
          },
          { first: firstSelector, second: secondSelector },
        ),
      { timeout: 5000 },
    )
    .toBe("clear");
}

/**
 * 要素の文字が並ぶ行数を数える。高さの固定値には頼らず、文字ごとの行ボックスの縦位置から数える。
 * ボタンのpaddingやアイコンの高さは数えない。
 */
export async function countTextLines(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const rects: { height: number; top: number }[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.width > 0 && rect.height > 0) rects.push({ height: rect.height, top: rect.top });
      }
    }
    rects.sort((a, b) => a.top - b.top);
    let lines = 0;
    let lineTop = Number.NEGATIVE_INFINITY;
    for (const rect of rects) {
      // 同じ行の文字は縦位置がほぼ同じ。行の高さの半分より下にずれたら次の行とみなす
      if (rect.top - lineTop > rect.height / 2) {
        lines += 1;
        lineTop = rect.top;
      }
    }
    return lines;
  });
}
