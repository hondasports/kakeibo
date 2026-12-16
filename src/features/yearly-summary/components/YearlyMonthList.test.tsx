import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  collectEmotionDeclarations,
  expectFocusVisibleOutline,
  findEmotionClassName,
} from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { QuietInteractionThemeProvider } from "../../ui";
import { YearlyMonthList } from "./YearlyMonthList";

const { useReducedMotionMock } = vi.hoisted(() => ({ useReducedMotionMock: vi.fn() }));

vi.mock("framer-motion", () => ({
  useReducedMotion: () => useReducedMotionMock(),
}));

const months = Array.from({ length: 12 }, (_, index) => ({
  month: `2026-${String(index + 1).padStart(2, "0")}`,
  totalAmountYen: index === 0 ? 1000 : index === 7 ? 2000 : 0,
  totalIncomeYen: index === 0 ? 2000 : 0,
}));

function renderWithQuietTheme(ui: ReactElement) {
  return renderWithProviders(<QuietInteractionThemeProvider>{ui}</QuietInteractionThemeProvider>);
}

function renderList(monthsValue = months) {
  return renderWithQuietTheme(
    <MemoryRouter>
      <YearlyMonthList months={monthsValue} />
    </MemoryRouter>,
  );
}

describe("YearlyMonthList", () => {
  beforeEach(() => {
    useReducedMotionMock.mockReturnValue(false);
  });

  it("12か月の一覧をlistとして表示し、各月から月次サマリーへ移れる", () => {
    renderList();

    const list = screen.getByRole("list", { name: "月ごとの支出一覧" });
    expect(list).toHaveAttribute("role", "list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(12);

    const augustLink = within(list).getByRole("link", {
      name: "2026年8月、支出2,000円、収入0円",
    });
    expect(augustLink).toHaveAttribute("href", "/months/2026-08");
    expect(within(augustLink).getByText("8月")).toBeInTheDocument();
    expect(within(augustLink).getByText("2,000円")).toBeInTheDocument();
  });

  it("読み込み中は0円の行を出さずスケルトンを表示する", () => {
    renderWithQuietTheme(
      <MemoryRouter>
        <YearlyMonthList isLoading months={months} />
      </MemoryRouter>,
    );

    expect(screen.getAllByTestId("yearly-month-list-skeleton")).toHaveLength(3);
    expect(screen.queryByRole("list", { name: "月ごとの支出一覧" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /2026年8月/ })).not.toBeInTheDocument();
  });

  it("月ごとの支出を同じ縮尺の横棒で比べられる", () => {
    renderList();

    expect(screen.getByTestId("yearly-month-bar-2026-01")).toHaveStyle({ width: "50%" });
    expect(screen.getByTestId("yearly-month-bar-2026-08")).toHaveStyle({ width: "100%" });
    expect(screen.getByTestId("yearly-month-bar-2026-02")).toHaveStyle({ width: "0%" });
    expect(
      screen.getByText("支出が最も大きい月を100%として、同じ縮尺で表示しています"),
    ).toBeInTheDocument();
  });

  it("桁数の違う金額でも金額列の幅を全行で共有する", () => {
    const unevenDigitMonths = months.map((month) => ({
      ...month,
      totalAmountYen: month.month === "2026-01" ? 9999 : month.month === "2026-08" ? 10000 : 0,
    }));
    renderList(unevenDigitMonths);

    const smallerAmount = screen.getByText("9,999円");
    const largerAmount = screen.getByText("10,000円");
    expect(largerAmount.style.width).not.toBe("");
    expect(smallerAmount.style.width).toBe(largerAmount.style.width);
  });

  it("999円だけの年では金額列幅を円2ch分込みの5ch以上にする", () => {
    const smallAmountMonths = months.map((month) => ({
      ...month,
      totalAmountYen: month.month === "2026-01" ? 999 : 0,
    }));
    renderList(smallAmountMonths);

    const amount = screen.getByText("999円");
    const widthInCh = Number(amount.style.width.match(/(\d+(?:\.\d+)?)ch/)?.[1]);
    expect(widthInCh).toBeGreaterThanOrEqual(5);
  });

  it("月次導線は波紋を出さずfocus-visibleの輪郭と44pxの高さを持つ", async () => {
    const user = userEvent.setup();
    renderList();

    const augustLink = screen.getByRole("link", {
      name: "2026年8月、支出2,000円、収入0円",
    });
    expectFocusVisibleOutline(augustLink);
    expect(findEmotionClassName(augustLink, "min-height:\\s*44px")).toBeTruthy();

    await user.click(augustLink);
    expect(document.querySelector(".MuiTouchRipple-root")).toBeNull();
  });

  it("月と金額を等幅数字で表示し、Paperで囲わない", () => {
    const { container } = renderList();

    const augustLink = screen.getByRole("link", {
      name: "2026年8月、支出2,000円、収入0円",
    });
    const monthLabel = within(augustLink).getByText("8月");
    const amount = within(augustLink).getByText("2,000円");
    expect(findEmotionClassName(monthLabel, "font-variant-numeric:\\s*tabular-nums")).toBeTruthy();
    expect(findEmotionClassName(amount, "font-variant-numeric:\\s*tabular-nums")).toBeTruthy();
    expect(container.querySelector(".MuiPaper-root")).toBeNull();
    expect(container.querySelector(".paper-panel")).toBeNull();
  });

  it("prefers-reduced-motion のとき行のtransitionを止める", () => {
    useReducedMotionMock.mockReturnValue(true);
    renderList();

    const augustLink = screen.getByRole("link", {
      name: "2026年8月、支出2,000円、収入0円",
    });
    expect(collectEmotionDeclarations(augustLink)).toMatch(/transition:\s*none/);
  });
});
