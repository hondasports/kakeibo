import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { isTransparent, textContrasts as contrastTextAgainst } from "../../../test/colorContrast";
import { MonthlySpendingCalendar } from "./MonthlySpendingCalendar";

/** 透明な背景は親へたどり、文字の下に実際に見える背景色を返す。 */
function effectiveBackground(element: Element): string {
  for (let current: Element | null = element; current; current = current.parentElement) {
    const background = getComputedStyle(current).backgroundColor;
    if (!isTransparent(background)) return background;
  }
  throw new Error("背景色を持つ祖先がありません");
}

/** マス内の文字（曜日・日付・状態）ごとに、文字色と背景のコントラスト比を返す。 */
function textContrasts(cell: HTMLElement) {
  return contrastTextAgainst(cell, effectiveBackground(cell));
}

describe("MonthlySpendingCalendar の文字コントラスト", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T03:00:00+09:00"));
    renderWithProviders(
      <MonthlySpendingCalendar
        expenses={[{ amountYen: 1200, date: "2026-11-17" }]}
        month="2026-11"
        onDateSelect={vi.fn()}
        weeklyStartDay={1}
      />,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    { state: "今日", name: "2026年11月18日、記録なし" },
    { state: "記録のある通常日", name: /^2026年11月17日、/ },
    { state: "これからの日", name: "2026年11月19日（これからの日）" },
    { state: "月外の日", name: /^2026年10月27日/ },
  ])("$state の文字は背景に対して 4.5:1 以上になる", ({ name }) => {
    const cell = screen.getByRole("button", { name });
    for (const { text, ratio } of textContrasts(cell)) {
      expect(ratio, text ?? "").toBeGreaterThanOrEqual(4.5);
    }
  });
});
