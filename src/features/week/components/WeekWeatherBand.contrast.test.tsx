import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { buildWeekBandDays } from "../lib/weekBand";
import { WeekWeatherBand } from "./WeekWeatherBand";

type Rgba = [number, number, number, number];

function parseRgba(color: string): Rgba {
  const match = color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
  if (!match) throw new Error(`rgb として読めない色です: ${color}`);
  return [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4] ?? 1)];
}

function compositeOver(foreground: Rgba, background: Rgba): Rgba {
  const alpha = foreground[3] + background[3] * (1 - foreground[3]);
  if (alpha === 0) return [0, 0, 0, 0];
  return [
    (foreground[0] * foreground[3] + background[0] * background[3] * (1 - foreground[3])) / alpha,
    (foreground[1] * foreground[3] + background[1] * background[3] * (1 - foreground[3])) / alpha,
    (foreground[2] * foreground[3] + background[2] * background[3] * (1 - foreground[3])) / alpha,
    alpha,
  ];
}

function isTransparent(color: string) {
  return color === "" || color === "transparent" || /^rgba\(.*,\s*0\)$/.test(color);
}

function effectiveBackground(element: Element): Rgba {
  const layers: Rgba[] = [];
  for (let current: Element | null = element; current; current = current.parentElement) {
    const background = getComputedStyle(current).backgroundColor;
    if (!isTransparent(background)) layers.push(parseRgba(background));
  }
  const bottom = layers.at(-1);
  if (!bottom) throw new Error("背景色を持つ祖先がありません");
  return layers
    .slice(0, -1)
    .reverse()
    .reduce((background, foreground) => compositeOver(foreground, background), bottom);
}

function relativeLuminance([red, green, blue]: Rgba): number {
  const [linearRed, linearGreen, linearBlue] = [red, green, blue].map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linearRed + 0.7152 * linearGreen + 0.0722 * linearBlue;
}

function contrastRatio(foreground: string, background: Rgba): number {
  const foregroundLuminance = relativeLuminance(parseRgba(foreground));
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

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

function getDayCell(dateLabel: string) {
  const list = screen.getByRole("list", { name: "今週の記録" });
  const cell = within(list)
    .getAllByRole("listitem")
    .find((item) => item.textContent?.includes(dateLabel));
  if (!cell) throw new Error(`cell not found: ${dateLabel}`);
  return cell;
}

describe("WeekWeatherBand の文字コントラスト", () => {
  it("最も濃い通常日のマスでも、文字は背景に対して 4.5:1 以上になる", () => {
    const days = buildWeekBandDays({
      weekStartDate: "2026-12-07",
      weekEndDate: "2026-12-13",
      today: "2026-12-13",
      expenses: [
        { date: "2026-12-07", amountYen: 300 },
        { date: "2026-12-08", amountYen: 100 },
        { date: "2026-12-09", amountYen: 200 },
      ],
    });
    renderWithProviders(<WeekWeatherBand days={days} showTotals />);

    expect(getDayCell("12/7")).toHaveAttribute("data-expense-weight", "3");
    for (const { text, ratio } of textContrasts(getDayCell("12/7"))) {
      expect(ratio, text ?? "").toBeGreaterThanOrEqual(4.5);
    }
  });

  it("最も濃い通常日が祝日でも、祝日の文字は背景に対して 4.5:1 以上になる", async () => {
    const days = buildWeekBandDays({
      weekStartDate: "2025-12-29",
      weekEndDate: "2026-01-04",
      today: "2026-01-04",
      expenses: [{ date: "2026-01-01", amountYen: 300 }],
    });
    renderWithProviders(<WeekWeatherBand days={days} showTotals />);

    const cell = getDayCell("1/1");
    await within(cell).findAllByText("元日");
    expect(cell).toHaveAttribute("data-expense-weight", "3");
    for (const { text, ratio } of textContrasts(cell)) {
      expect(ratio, text ?? "").toBeGreaterThanOrEqual(4.5);
    }
  });
});
