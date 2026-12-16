import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { MonthlySpendingCalendar } from "./MonthlySpendingCalendar";

// WCAG 2.1 の相対輝度とコントラスト比。色は getComputedStyle が返す `rgb(r, g, b)` で受け取る。
function parseRgb(color: string): [number, number, number] {
  const match = color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) throw new Error(`rgb として読めない色です: ${color}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function relativeLuminance(color: string): number {
  const [red, green, blue] = parseRgb(color).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foreground: string, background: string): number {
  const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background));
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

function isTransparent(color: string) {
  return color === "" || color === "transparent" || /^rgba\(.*,\s*0\)$/.test(color);
}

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
  const background = effectiveBackground(cell);
  const textElements = Array.from(cell.querySelectorAll<HTMLElement>("span")).filter((element) =>
    Array.from(element.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
    ),
  );
  expect(textElements.length).toBeGreaterThan(0);
  return textElements.map((element) => ({
    text: element.textContent,
    ratio: contrastRatio(getComputedStyle(element).color, background),
  }));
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
