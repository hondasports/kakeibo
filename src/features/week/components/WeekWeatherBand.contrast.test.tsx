import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import {
  compositeOver,
  isTransparent,
  parseRgba,
  textContrasts as contrastTextAgainst,
  type Rgba,
} from "../../../test/colorContrast";
import { buildWeekBandDays } from "../lib/weekBand";
import { WeekWeatherBand } from "./WeekWeatherBand";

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

function textContrasts(cell: HTMLElement) {
  return contrastTextAgainst(cell, effectiveBackground(cell));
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
