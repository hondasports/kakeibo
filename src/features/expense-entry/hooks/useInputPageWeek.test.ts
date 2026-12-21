import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, addWeeks, getCurrentWeekStartDate } from "../../week";
import { useInputPageWeek } from "./useInputPageWeek";

const { useQueryMock, getOrCreateSessionMock } = vi.hoisted(() => ({
  useQueryMock: vi.fn(),
  getOrCreateSessionMock: vi.fn(),
}));

vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
  useMutation: () => getOrCreateSessionMock,
}));

const session = {
  weekStartDate: "2026-06-15",
  weekEndDate: "2026-06-21",
  status: "draft" as const,
};

describe("useInputPageWeek", () => {
  beforeEach(() => {
    useQueryMock.mockReset();
    getOrCreateSessionMock.mockReset();
    useQueryMock.mockReturnValue({ weeklyStartDay: 1 });
  });

  it("initialEntryDateが前週なら、その日を含む週のセッションを開く", async () => {
    getOrCreateSessionMock.mockResolvedValue(session);
    const currentWeekStartDate = getCurrentWeekStartDate(1);
    const previousWeekStartDate = addWeeks(currentWeekStartDate, -1);
    const initialEntryDate = addDays(previousWeekStartDate, 2);

    const { result } = renderHook(() => useInputPageWeek({ initialEntryDate }));

    await waitFor(() =>
      expect(getOrCreateSessionMock).toHaveBeenCalledWith({ weekStartDate: previousWeekStartDate }),
    );
    expect(result.current.weekStartDate).toBe(previousWeekStartDate);
    expect(result.current.isCurrentWeek).toBe(false);
  });

  it("initialEntryDateの週はユーザーの週開始曜日で求める", async () => {
    useQueryMock.mockReturnValue({ weeklyStartDay: 3 });
    getOrCreateSessionMock.mockResolvedValue(session);
    const currentWeekStartDate = getCurrentWeekStartDate(3);
    const previousWeekStartDate = addWeeks(currentWeekStartDate, -1);
    const initialEntryDate = addDays(previousWeekStartDate, 2);

    const { result } = renderHook(() => useInputPageWeek({ initialEntryDate }));

    await waitFor(() =>
      expect(getOrCreateSessionMock).toHaveBeenCalledWith({ weekStartDate: previousWeekStartDate }),
    );
    expect(result.current.weekStartDate).toBe(previousWeekStartDate);
  });

  it("initialEntryDateが未来週や不正な日付なら今週を開く", async () => {
    getOrCreateSessionMock.mockResolvedValue(session);
    const currentWeekStartDate = getCurrentWeekStartDate(1);
    const nextWeekStartDate = addWeeks(currentWeekStartDate, 1);

    const futureWeek = renderHook(() => useInputPageWeek({ initialEntryDate: nextWeekStartDate }));
    await waitFor(() =>
      expect(getOrCreateSessionMock).toHaveBeenCalledWith({ weekStartDate: currentWeekStartDate }),
    );
    expect(futureWeek.result.current.weekStartDate).toBe(currentWeekStartDate);
    futureWeek.unmount();

    getOrCreateSessionMock.mockClear();
    const invalidDate = renderHook(() => useInputPageWeek({ initialEntryDate: "not-a-date" }));
    await waitFor(() =>
      expect(getOrCreateSessionMock).toHaveBeenCalledWith({ weekStartDate: currentWeekStartDate }),
    );
    expect(invalidDate.result.current.weekStartDate).toBe(currentWeekStartDate);
  });

  it("セッション読込に失敗したあと再試行で再取得できる", async () => {
    getOrCreateSessionMock
      .mockRejectedValueOnce(new Error("network error"))
      .mockResolvedValueOnce(session);

    const { result } = renderHook(() => useInputPageWeek());

    await waitFor(() => expect(result.current.sessionError).not.toBe(""));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.weekSession).toBeNull();

    act(() => result.current.retrySession());

    await waitFor(() => expect(result.current.weekSession).not.toBeNull());
    expect(result.current.sessionError).toBe("");
    expect(result.current.isLoading).toBe(false);
    expect(getOrCreateSessionMock).toHaveBeenCalledTimes(2);
  });

  it("再試行も失敗したらエラー表示に戻る", async () => {
    getOrCreateSessionMock.mockRejectedValue(new Error("always fails"));

    const { result } = renderHook(() => useInputPageWeek());

    await waitFor(() => expect(result.current.sessionError).not.toBe(""));

    act(() => result.current.retrySession());

    await waitFor(() => expect(getOrCreateSessionMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.sessionError).not.toBe("");
    expect(result.current.weekSession).toBeNull();
  });

  it("再試行の実行中は二重にセッション取得を呼ばない", async () => {
    let resolveRetry: ((value: typeof session) => void) | undefined;
    getOrCreateSessionMock.mockRejectedValueOnce(new Error("network error")).mockImplementationOnce(
      () =>
        new Promise<typeof session>((resolve) => {
          resolveRetry = resolve;
        }),
    );

    const { result } = renderHook(() => useInputPageWeek());

    await waitFor(() => expect(result.current.sessionError).not.toBe(""));

    act(() => result.current.retrySession());
    expect(result.current.isLoading).toBe(true);

    act(() => result.current.retrySession());
    expect(getOrCreateSessionMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveRetry?.(session);
    });
    await waitFor(() => expect(result.current.weekSession).not.toBeNull());
  });
});
