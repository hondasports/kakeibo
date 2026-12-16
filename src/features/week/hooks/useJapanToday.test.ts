import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useJapanToday, useJapanTodayWithRefresh } from "./useJapanToday";

describe("useJapanToday", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("JST午前0時をまたぐと今日を更新し、翌日の午前0時も続けて更新する", () => {
    vi.setSystemTime(new Date("2026-12-08T23:59:50+09:00"));
    const { result } = renderHook(() => useJapanToday());

    expect(result.current).toBe("2026-12-08");

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current).toBe("2026-12-09");

    act(() => {
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    });
    expect(result.current).toBe("2026-12-10");
  });

  it("タイマーが午前0時より早く発火して日付が変わらなくても、次の午前0時タイマーを再予約して更新する", () => {
    // 23:59:50 に 10 秒後のタイマーが予約される
    vi.setSystemTime(new Date("2026-12-08T23:59:50+09:00"));
    const { result } = renderHook(() => useJapanToday());
    expect(result.current).toBe("2026-12-08");

    // システム時刻が 5 秒遅れた状態にし、予約済みタイマーを 23:59:55（午前0時の 5 秒前）に発火させる
    vi.setSystemTime(new Date("2026-12-08T23:59:45+09:00"));
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current).toBe("2026-12-08");

    // 1 秒後（23:59:56）でもまだ日付は変わらない
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current).toBe("2026-12-08");

    // 残り 4 秒を進めて JST 2026-12-09 00:00:00 に到達したとき、再予約されたタイマーで更新される
    act(() => {
      vi.advanceTimersByTime(4_000);
    });
    expect(result.current).toBe("2026-12-09");
  });
});

describe("useJapanTodayWithRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("refreshToday を呼ぶと、タイマー発火前でも現在のJSTの今日へ更新する", () => {
    vi.setSystemTime(new Date("2026-12-09T03:00:00Z")); // 2026-12-09 12:00 JST
    const { result } = renderHook(() => useJapanTodayWithRefresh());
    expect(result.current.today).toBe("2026-12-09");

    // タイマーを進めずにシステム時刻だけ 2026-12-10 00:05 JST へ進める
    vi.setSystemTime(new Date("2026-12-09T15:05:00Z"));
    act(() => {
      result.current.refreshToday();
    });

    expect(result.current.today).toBe("2026-12-10");
  });
});
