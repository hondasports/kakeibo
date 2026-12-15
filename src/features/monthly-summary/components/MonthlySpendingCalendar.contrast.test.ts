import { describe, expect, it } from "vitest";
import { designTokens } from "../../../designTokens";

// WCAG 2.1 の相対輝度とコントラスト比。
function toLinear(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const value = hex.replace("#", "");
  const [red, green, blue] = [0, 2, 4].map((index) =>
    toLinear(Number.parseInt(value.slice(index, index + 2), 16)),
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const lighter = Math.max(relativeLuminance(foregroundHex), relativeLuminance(backgroundHex));
  const darker = Math.min(relativeLuminance(foregroundHex), relativeLuminance(backgroundHex));
  return (lighter + 0.05) / (darker + 0.05);
}

describe("MonthlySpendingCalendar の文字コントラスト", () => {
  it("今日の白文字は主色の背景に対して 4.5:1 以上になる", () => {
    expect(
      contrastRatio(designTokens.color.primary.contrastText, designTokens.color.primary.main),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("通常日の文字は帯の背景に対して 4.5:1 以上になる", () => {
    expect(
      contrastRatio(designTokens.color.text.primary, designTokens.color.surface.panel),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("月外・これからの日の文字は沈んだ面に対して 4.5:1 以上になる", () => {
    expect(
      contrastRatio(designTokens.color.text.secondary, designTokens.color.surface.sunken),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
