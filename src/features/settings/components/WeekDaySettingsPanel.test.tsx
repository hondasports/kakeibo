import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import { WeekDaySettingsPanel } from "./WeekDaySettingsPanel";

const { useMutationMock, useQueryMock, useReducedMotionMock } = vi.hoisted(() => ({
  useMutationMock: vi.fn(),
  useQueryMock: vi.fn(),
  useReducedMotionMock: vi.fn(),
}));

vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>();
  return { ...actual, useReducedMotion: () => useReducedMotionMock() };
});

vi.mock("../../../../convex/_generated/api", () => ({
  api: {
    users: {
      queries: {
        getUserProfile: "users.queries.getUserProfile",
      },
      mutations: {
        updateWeeklyDays: "users.mutations.updateWeeklyDays",
      },
    },
  },
}));

vi.mock("convex/react", () => ({
  useMutation: useMutationMock,
  useQuery: useQueryMock,
}));

describe("WeekDaySettingsPanel", () => {
  beforeEach(() => {
    useQueryMock.mockReset();
    useMutationMock.mockReset();
    useReducedMotionMock.mockReset();
    useReducedMotionMock.mockReturnValue(false);
    useQueryMock.mockReturnValue(undefined);
    useMutationMock.mockReturnValue(vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("プロファイル取得中はローディング状態を表示する", () => {
    useQueryMock.mockReturnValue(undefined);

    renderWithProviders(<WeekDaySettingsPanel />);

    expect(screen.getByLabelText("週の設定を読み込んでいます")).toBeInTheDocument();
  });

  it("初期値と自動算出された週末日が表示される", () => {
    useQueryMock.mockReturnValue({
      monthlyIncome: null,
      weeklyStartDay: 1,
      weeklyEndDay: 0,
    });

    renderWithProviders(<WeekDaySettingsPanel />);

    expect(screen.getByLabelText("週の始まり")).toHaveTextContent("月曜日");
    expect(screen.getByRole("status", { name: "週の終わり" })).toHaveTextContent("日曜日");
    expect(screen.getByText(/月曜日.*から.*日曜日.*まで/)).toBeInTheDocument();
  });

  it("開始曜日を変えると保存前に7日帯プレビューの並びが変わり、開始・終了・今日が文字で分かる", async () => {
    useQueryMock.mockReturnValue({
      monthlyIncome: null,
      weeklyStartDay: 1,
      weeklyEndDay: 0,
    });

    renderWithProviders(<WeekDaySettingsPanel />);

    const preview = screen.getByTestId("weekday-order-preview");
    expect(preview).toHaveAttribute("role", "list");
    const itemTexts = () =>
      within(preview)
        .getAllByRole("listitem")
        .map((item) => item.textContent ?? "");
    expect(itemTexts().map((text) => text[0])).toEqual(["月", "火", "水", "木", "金", "土", "日"]);
    expect(itemTexts().filter((text) => text.includes("開始"))).toHaveLength(1);
    expect(itemTexts().filter((text) => text.includes("終了"))).toHaveLength(1);
    expect(itemTexts().filter((text) => text.includes("今日"))).toHaveLength(1);

    await userEvent.click(screen.getByLabelText("週の始まり"));
    await userEvent.click(screen.getByRole("option", { name: "火曜日" }));

    expect(itemTexts().map((text) => text[0])).toEqual(["火", "水", "木", "金", "土", "日", "月"]);
    expect(itemTexts()[0]).toContain("開始");
    expect(itemTexts()[6]).toContain("終了");
  });

  it("開いたままJSTの日付が変わると、タイマー・タブ復帰・フォーカスで今日とaria-currentを更新する", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T23:59:59+09:00"));
    useReducedMotionMock.mockReturnValue(true);
    useQueryMock.mockReturnValue({
      monthlyIncome: null,
      weeklyStartDay: 1,
      weeklyEndDay: 0,
    });

    renderWithProviders(<WeekDaySettingsPanel />);

    const previewItems = () =>
      within(screen.getByTestId("weekday-order-preview")).getAllByRole("listitem");
    const expectPreviewToday = (weekdayLabel: string) => {
      const items = previewItems();
      const todayItems = items.filter((item) => item.textContent?.includes("今日"));
      expect(todayItems).toHaveLength(1);
      expect(todayItems[0]?.textContent?.startsWith(weekdayLabel)).toBe(true);
      expect(todayItems[0]).toHaveAttribute("aria-current", "date");
      expect(items.filter((item) => item.getAttribute("aria-current") === "date")).toHaveLength(1);
    };

    expectPreviewToday("火");

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expectPreviewToday("水");

    vi.setSystemTime(new Date("2026-12-10T00:00:05+09:00"));
    act(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expectPreviewToday("木");

    vi.setSystemTime(new Date("2026-12-11T00:00:05+09:00"));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expectPreviewToday("金");
  });

  it("reduced motionでは帯プレビューを動きなしで描画する", () => {
    useReducedMotionMock.mockReturnValue(true);
    useQueryMock.mockReturnValue({
      monthlyIncome: null,
      weeklyStartDay: 1,
      weeklyEndDay: 0,
    });

    renderWithProviders(<WeekDaySettingsPanel />);

    expect(
      screen.getByTestId("weekday-order-preview").querySelectorAll("[data-preview-motion='none']"),
    ).toHaveLength(7);
  });

  it("値を変更して保存できる", async () => {
    const mockUpdate = vi.fn().mockResolvedValue(undefined);
    useMutationMock.mockReturnValue(mockUpdate);
    useQueryMock.mockReturnValue({
      monthlyIncome: null,
      weeklyStartDay: 1,
      weeklyEndDay: 0,
    });

    renderWithProviders(<WeekDaySettingsPanel />);

    await userEvent.click(screen.getByLabelText("週の始まり"));
    await userEvent.click(screen.getByRole("option", { name: "火曜日" }));

    await userEvent.click(screen.getByRole("button", { name: "変更を保存" }));

    expect(mockUpdate).toHaveBeenCalledWith({
      weeklyStartDay: 2,
      weeklyEndDay: 1,
    });
  });

  it("保存中はボタンが無効になる", async () => {
    let resolveMutation: (() => void) | undefined;
    const mockUpdate = vi.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveMutation = resolve;
        }),
    );
    useMutationMock.mockReturnValue(mockUpdate);
    useQueryMock.mockReturnValue({
      monthlyIncome: null,
      weeklyStartDay: 1,
      weeklyEndDay: 0,
    });

    renderWithProviders(<WeekDaySettingsPanel />);

    await userEvent.click(screen.getByLabelText("週の始まり"));
    await userEvent.click(screen.getByRole("option", { name: "火曜日" }));
    await userEvent.click(screen.getByRole("button", { name: "変更を保存" }));

    expect(screen.getByRole("button", { name: "保存中…" })).toBeDisabled();

    if (resolveMutation) {
      resolveMutation();
    }
  });

  it("値が未変更なら保存ボタンは無効で、変更すると未保存表示になる", async () => {
    useQueryMock.mockReturnValue({
      monthlyIncome: null,
      weeklyStartDay: 1,
      weeklyEndDay: 0,
    });

    renderWithProviders(<WeekDaySettingsPanel />);

    expect(screen.getByRole("button", { name: "変更を保存" })).toBeDisabled();
    expect(screen.queryByText("未保存の変更があります")).not.toBeInTheDocument();

    await userEvent.click(screen.getByLabelText("週の始まり"));
    await userEvent.click(screen.getByRole("option", { name: "火曜日" }));

    expect(screen.getByRole("button", { name: "変更を保存" })).toBeEnabled();
    expect(screen.getByText("未保存の変更があります")).toBeInTheDocument();
  });

  it("保存に失敗したらエラー通知を表示する", async () => {
    useMutationMock.mockReturnValue(vi.fn().mockRejectedValue(new Error("save failed")));
    useQueryMock.mockReturnValue({
      monthlyIncome: null,
      weeklyStartDay: 1,
      weeklyEndDay: 0,
    });

    renderWithProviders(<WeekDaySettingsPanel />);

    await userEvent.click(screen.getByLabelText("週の始まり"));
    await userEvent.click(screen.getByRole("option", { name: "火曜日" }));
    await userEvent.click(screen.getByRole("button", { name: "変更を保存" }));

    const errorMessage = await screen.findByText("週の設定を保存できませんでした");
    expect(errorMessage).toBeInTheDocument();
    expect(errorMessage.closest(".MuiAlert-root")).toHaveClass("MuiAlert-colorError");
  });
});
