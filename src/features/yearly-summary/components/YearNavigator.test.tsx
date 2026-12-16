import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  collectDocumentCssText,
  collectEmotionDeclarations,
  expectFocusVisibleOutline,
} from "../../../test/cssText";
import { renderWithDatePickers } from "../../../test/render";
import { QuietInteractionThemeProvider } from "../../ui";
import { YearNavigator } from "./YearNavigator";

const { useReducedMotionMock } = vi.hoisted(() => ({ useReducedMotionMock: vi.fn() }));

vi.mock("framer-motion", () => ({
  useReducedMotion: () => useReducedMotionMock(),
}));

function renderWithQuietDatePickers(ui: ReactElement) {
  return renderWithDatePickers(<QuietInteractionThemeProvider>{ui}</QuietInteractionThemeProvider>);
}

describe("YearNavigator", () => {
  beforeEach(() => {
    useReducedMotionMock.mockReturnValue(false);
  });

  it("前年・今年・次年と年ピッカーを表示する", () => {
    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="2026"
        onCurrentYear={vi.fn()}
        onNextYear={vi.fn()}
        onPreviousYear={vi.fn()}
        onYearChange={vi.fn()}
        year="2025"
      />,
    );

    expect(screen.getByRole("button", { name: "前年へ" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "今年へ" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "次年へ" })).toBeEnabled();
    expect(screen.getByLabelText("2025年を選択")).toBeInTheDocument();
  });

  it("年ピッカーを開くボタンに、年を選ぶ操作だと分かる名前を付ける", () => {
    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="2026"
        onCurrentYear={vi.fn()}
        onNextYear={vi.fn()}
        onPreviousYear={vi.fn()}
        onYearChange={vi.fn()}
        year="2025"
      />,
    );

    expect(
      screen.getByRole("button", { name: "表示する年を選ぶ（現在: 2025年）" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /日付を選択/ })).not.toBeInTheDocument();
  });

  it("SPでも今年ボタンの文言を表示し、前年・次年はアイコンだけにする", () => {
    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="2026"
        onCurrentYear={vi.fn()}
        onNextYear={vi.fn()}
        onPreviousYear={vi.fn()}
        onYearChange={vi.fn()}
        year="2025"
      />,
    );

    expect(collectEmotionDeclarations(screen.getByText("今年"))).toMatch(/display\s*:\s*inline/);
    expect(collectEmotionDeclarations(screen.getByText("今年"))).toMatch(
      /white-space\s*:\s*nowrap/,
    );
    expect(collectEmotionDeclarations(screen.getByText("前年"))).toMatch(/display\s*:\s*none/);
    expect(collectEmotionDeclarations(screen.getByText("次年"))).toMatch(/display\s*:\s*none/);
  });

  it("SPでは年ピッカーの入力も44pxの高さを持つ", () => {
    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="2026"
        onCurrentYear={vi.fn()}
        onNextYear={vi.fn()}
        onPreviousYear={vi.fn()}
        onYearChange={vi.fn()}
        year="2025"
      />,
    );

    const input = screen.getByLabelText("2025年を選択");
    const formControl = input.closest(".MuiFormControl-root");
    const emotionClassName = Array.from(formControl?.classList ?? []).find((name) =>
      name.startsWith("css-"),
    );
    expect(emotionClassName).toBeTruthy();
    expect(collectDocumentCssText()).toMatch(
      new RegExp(`\\.${emotionClassName}\\s+\\.MuiInputBase-root\\s*\\{[^}]*min-height:\\s*44px`),
    );
  });

  it("年ピッカーの入力は等幅数字で表示する", () => {
    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="2026"
        onCurrentYear={vi.fn()}
        onNextYear={vi.fn()}
        onPreviousYear={vi.fn()}
        onYearChange={vi.fn()}
        year="2025"
      />,
    );

    const input = screen.getByLabelText("2025年を選択");
    const formControl = input.closest(".MuiFormControl-root");
    const emotionClassName = Array.from(formControl?.classList ?? []).find((name) =>
      name.startsWith("css-"),
    );
    expect(emotionClassName).toBeTruthy();
    expect(collectDocumentCssText()).toMatch(
      new RegExp(
        `\\.${emotionClassName}\\s+\\.MuiInputBase-input\\s*\\{[^}]*font-variant-numeric:\\s*tabular-nums`,
      ),
    );
  });

  it("今年表示では次年と今年ボタンを無効化する", () => {
    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="2026"
        onCurrentYear={vi.fn()}
        onNextYear={vi.fn()}
        onPreviousYear={vi.fn()}
        onYearChange={vi.fn()}
        year="2026"
      />,
    );

    expect(screen.getByRole("button", { name: "今年へ" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "次年へ" })).toBeDisabled();
  });

  it("前年・今年・次年の操作を通知する", async () => {
    const user = userEvent.setup();
    const onPreviousYear = vi.fn();
    const onCurrentYear = vi.fn();
    const onNextYear = vi.fn();

    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="2026"
        onCurrentYear={onCurrentYear}
        onNextYear={onNextYear}
        onPreviousYear={onPreviousYear}
        onYearChange={vi.fn()}
        year="2025"
      />,
    );

    await user.click(screen.getByRole("button", { name: "前年へ" }));
    await user.click(screen.getByRole("button", { name: "今年へ" }));
    await user.click(screen.getByRole("button", { name: "次年へ" }));

    expect(onPreviousYear).toHaveBeenCalledTimes(1);
    expect(onCurrentYear).toHaveBeenCalledTimes(1);
    expect(onNextYear).toHaveBeenCalledTimes(1);
  });

  it("不正な年でもピッカーを表示する", () => {
    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="invalid"
        onCurrentYear={vi.fn()}
        onNextYear={vi.fn()}
        onPreviousYear={vi.fn()}
        onYearChange={vi.fn()}
        year="invalid"
      />,
    );

    expect(screen.getByLabelText("年を選択")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "表示する年を選ぶ" })).toBeInTheDocument();
  });

  it("年ピッカーで選んだ年を通知する", async () => {
    const user = userEvent.setup();
    const onYearChange = vi.fn();

    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="2026"
        onCurrentYear={vi.fn()}
        onNextYear={vi.fn()}
        onPreviousYear={vi.fn()}
        onYearChange={onYearChange}
        year="2025"
      />,
    );

    await user.click(screen.getByRole("button", { name: "表示する年を選ぶ（現在: 2025年）" }));
    await user.click(screen.getByRole("radio", { name: /^2024$/ }));

    expect(onYearChange).toHaveBeenCalledWith("2024");
  });

  it("年ピッカーの年はfocus-visibleの輪郭を持ち、選択状態を太字と下線で示す", async () => {
    const user = userEvent.setup();
    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="2026"
        onCurrentYear={vi.fn()}
        onNextYear={vi.fn()}
        onPreviousYear={vi.fn()}
        onYearChange={vi.fn()}
        year="2025"
      />,
    );

    await user.click(screen.getByRole("button", { name: "表示する年を選ぶ（現在: 2025年）" }));
    const selectedYear = screen.getByRole("radio", { name: /^2025$/ });
    expectFocusVisibleOutline(selectedYear);

    const selectedRuleBodies = Array.from(
      collectDocumentCssText().matchAll(/\.css-[^\s{]+\.MuiYearCalendar-selected\s*\{([^}]*)\}/g),
    )
      .map((match) => match[1])
      .join("\n");
    expect(selectedRuleBodies).toMatch(/font-weight:\s*700/);
    expect(selectedRuleBodies).toMatch(/box-shadow:\s*inset 0 -2px 0 0 currentColor/);
    expect(selectedRuleBodies).toMatch(/background-color:\s*transparent/);
  });

  it("年移動と年ピッカーの操作は波紋を出さずfocus-visibleの輪郭を持つ", async () => {
    const user = userEvent.setup();
    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="2026"
        onCurrentYear={vi.fn()}
        onNextYear={vi.fn()}
        onPreviousYear={vi.fn()}
        onYearChange={vi.fn()}
        year="2025"
      />,
    );

    const previousButton = screen.getByRole("button", { name: "前年へ" });
    expectFocusVisibleOutline(previousButton);
    expectFocusVisibleOutline(
      screen.getByRole("button", { name: "表示する年を選ぶ（現在: 2025年）" }),
    );

    await user.click(previousButton);
    expect(document.querySelector(".MuiTouchRipple-root")).toBeNull();
  });

  it("prefers-reduced-motion のとき年移動のtransitionを止める", () => {
    useReducedMotionMock.mockReturnValue(true);
    renderWithQuietDatePickers(
      <YearNavigator
        currentYear="2026"
        onCurrentYear={vi.fn()}
        onNextYear={vi.fn()}
        onPreviousYear={vi.fn()}
        onYearChange={vi.fn()}
        year="2025"
      />,
    );

    expect(collectEmotionDeclarations(screen.getByRole("button", { name: "前年へ" }))).toMatch(
      /transition:\s*none/,
    );
  });
});
