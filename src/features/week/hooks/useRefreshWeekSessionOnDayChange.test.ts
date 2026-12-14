import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useRefreshWeekSessionOnDayChange } from "./useRefreshWeekSessionOnDayChange";

const previousWeek = {
  weekStartDate: "2026-12-07",
  weekEndDate: "2026-12-13",
};

const currentWeek = {
  weekStartDate: "2026-12-14",
  weekEndDate: "2026-12-20",
};

type WeekSessionRange = {
  weekStartDate: string;
  weekEndDate: string;
};

type HookProps = {
  today: string;
  weekSession: WeekSessionRange;
  isWeekSessionLoading: boolean;
};

function renderRefreshWeekSessionHook({
  today = "2026-12-14",
  weekSession = previousWeek,
  isWeekSessionLoading = false,
}: {
  today?: string;
  weekSession?: WeekSessionRange;
  isWeekSessionLoading?: boolean;
} = {}) {
  const retrySession = vi.fn();
  const utils = renderHook(
    (props: HookProps) =>
      useRefreshWeekSessionOnDayChange(
        props.today,
        props.weekSession,
        retrySession,
        props.isWeekSessionLoading,
      ),
    { initialProps: { today, weekSession, isWeekSessionLoading } },
  );
  return { retrySession, ...utils };
}

describe("useRefreshWeekSessionOnDayChange", () => {
  it("今日が週の外なら取り直し、取り直し中は重ねて呼ばない", () => {
    const weekSession = { ...previousWeek };
    const { retrySession, rerender } = renderRefreshWeekSessionHook({ weekSession });

    expect(retrySession).toHaveBeenCalledTimes(1);

    rerender({ today: "2026-12-14", weekSession, isWeekSessionLoading: false });
    rerender({ today: "2026-12-14", weekSession, isWeekSessionLoading: true });
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    rerender({ today: "2026-12-14", weekSession, isWeekSessionLoading: true });

    expect(retrySession).toHaveBeenCalledTimes(1);
  });

  it("今日を含む週が返ったら止まる", () => {
    const firstWeekSession = { ...previousWeek };
    const { retrySession, rerender } = renderRefreshWeekSessionHook({
      weekSession: firstWeekSession,
    });

    expect(retrySession).toHaveBeenCalledTimes(1);

    rerender({ today: "2026-12-14", weekSession: firstWeekSession, isWeekSessionLoading: true });
    rerender({ today: "2026-12-14", weekSession: currentWeek, isWeekSessionLoading: false });
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    rerender({ today: "2026-12-14", weekSession: currentWeek, isWeekSessionLoading: false });

    expect(retrySession).toHaveBeenCalledTimes(1);
  });

  it("古い週が返ったら、次の描画でもう一度取り直せる", () => {
    const firstWeekSession = { ...previousWeek };
    const returnedStaleWeekSession = { ...previousWeek };
    const { retrySession, rerender } = renderRefreshWeekSessionHook({
      weekSession: firstWeekSession,
    });

    expect(retrySession).toHaveBeenCalledTimes(1);

    rerender({ today: "2026-12-14", weekSession: firstWeekSession, isWeekSessionLoading: true });
    rerender({
      today: "2026-12-14",
      weekSession: returnedStaleWeekSession,
      isWeekSessionLoading: false,
    });
    expect(retrySession).toHaveBeenCalledTimes(1);

    rerender({
      today: "2026-12-14",
      weekSession: returnedStaleWeekSession,
      isWeekSessionLoading: false,
    });
    expect(retrySession).toHaveBeenCalledTimes(2);
  });

  it("返った週が同じオブジェクトでも、読み込み完了後の次の描画でもう一度取り直せる", () => {
    const weekSession = { ...previousWeek };
    const { retrySession, rerender } = renderRefreshWeekSessionHook({ weekSession });

    expect(retrySession).toHaveBeenCalledTimes(1);

    rerender({ today: "2026-12-14", weekSession, isWeekSessionLoading: true });
    rerender({ today: "2026-12-14", weekSession, isWeekSessionLoading: false });
    expect(retrySession).toHaveBeenCalledTimes(1);

    rerender({ today: "2026-12-14", weekSession, isWeekSessionLoading: false });
    expect(retrySession).toHaveBeenCalledTimes(2);
  });

  it("古い週が返ったら、次のフォーカスでもう一度取り直せる", () => {
    const firstWeekSession = { ...previousWeek };
    const returnedStaleWeekSession = { ...previousWeek };
    const { retrySession, rerender } = renderRefreshWeekSessionHook({
      weekSession: firstWeekSession,
    });

    expect(retrySession).toHaveBeenCalledTimes(1);

    rerender({ today: "2026-12-14", weekSession: firstWeekSession, isWeekSessionLoading: true });
    rerender({
      today: "2026-12-14",
      weekSession: returnedStaleWeekSession,
      isWeekSessionLoading: false,
    });
    expect(retrySession).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(retrySession).toHaveBeenCalledTimes(2);

    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    rerender({
      today: "2026-12-14",
      weekSession: returnedStaleWeekSession,
      isWeekSessionLoading: false,
    });
    expect(retrySession).toHaveBeenCalledTimes(2);
  });

  it("古い週が返ったら、タブ復帰でもう一度取り直せる", () => {
    const firstWeekSession = { ...previousWeek };
    const returnedStaleWeekSession = { ...previousWeek };
    const { retrySession, rerender } = renderRefreshWeekSessionHook({
      weekSession: firstWeekSession,
    });

    rerender({ today: "2026-12-14", weekSession: firstWeekSession, isWeekSessionLoading: true });
    rerender({
      today: "2026-12-14",
      weekSession: returnedStaleWeekSession,
      isWeekSessionLoading: false,
    });
    expect(retrySession).toHaveBeenCalledTimes(1);

    act(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(retrySession).toHaveBeenCalledTimes(2);
  });
});
