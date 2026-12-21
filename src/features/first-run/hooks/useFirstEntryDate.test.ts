import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useFirstEntryDate } from "./useFirstEntryDate";

const dateOptions = [
  { isoDate: "2026-12-07", label: "12/7（月）" },
  { isoDate: "2026-12-08", label: "12/8（火）今日" },
];

const nextDateOptions = [
  { isoDate: "2026-12-07", label: "12/7（月）" },
  { isoDate: "2026-12-08", label: "12/8（火）" },
  { isoDate: "2026-12-09", label: "12/9（水）今日" },
];

type HookArgs = Parameters<typeof useFirstEntryDate>[0];

function renderFirstEntryDate(overrides: Partial<HookArgs> = {}) {
  const initialProps = {
    dateOptions,
    defaultDate: "2026-12-08",
    ...overrides,
  } as HookArgs;
  return renderHook((props: HookArgs) => useFirstEntryDate(props), { initialProps });
}

function confirmDate(result: ReturnType<typeof renderFirstEntryDate>["result"]) {
  let confirmedDate: string | null | undefined;
  act(() => {
    confirmedDate = result.current.confirmDateForSubmit();
  });
  return confirmedDate;
}

describe("useFirstEntryDate", () => {
  it("送信日付は表示中の日付と一致し、日付候補の1つになる", () => {
    const { result } = renderFirstEntryDate();

    expect(result.current.displayedDate).toBe("2026-12-08");
    const confirmedDate = confirmDate(result);

    expect(confirmedDate).toBe(result.current.displayedDate);
    expect(dateOptions.some((option) => option.isoDate === confirmedDate)).toBe(true);
  });

  it("日付を選んでいないときは defaultDate の変更に追従して表示と送信日付を更新する", () => {
    const { result, rerender } = renderFirstEntryDate();
    expect(result.current.displayedDate).toBe("2026-12-08");

    rerender({ dateOptions: nextDateOptions, defaultDate: "2026-12-09" });

    expect(result.current.displayedDate).toBe("2026-12-09");
    expect(confirmDate(result)).toBe("2026-12-09");
  });

  it("週セッションの更新中は、表示を空にして理由を示し、送信日付を返さない", () => {
    const { result } = renderFirstEntryDate({ isWeekUpdating: true });

    expect(result.current.isWeekDatePending).toBe(true);
    expect(result.current.displayedDate).toBe("");
    expect(result.current.canSaveDate).toBe(false);
    expect(result.current.dateNotice).toBe(
      "今週の日付を更新しています。更新が終わると保存できます。",
    );
    expect(confirmDate(result)).toBeNull();
  });

  it("defaultDate が候補に無い週の取り直し待ちでは、候補が届くまで送信日付を返さない", () => {
    const { result, rerender } = renderFirstEntryDate({ defaultDate: "2026-12-14" });

    expect(result.current.isWeekDatePending).toBe(true);
    expect(result.current.displayedDate).toBe("");
    expect(result.current.canSaveDate).toBe(false);
    expect(result.current.dateNotice).toBe(
      "今週の日付を更新しています。更新が終わると保存できます。",
    );
    expect(confirmDate(result)).toBeNull();

    rerender({
      dateOptions: [{ isoDate: "2026-12-14", label: "12/14（月）今日" }],
      defaultDate: "2026-12-14",
    });

    expect(result.current.isWeekDatePending).toBe(false);
    expect(result.current.displayedDate).toBe("2026-12-14");
    expect(result.current.canSaveDate).toBe(true);
    expect(result.current.dateNotice).toBe("");
    expect(confirmDate(result)).toBe("2026-12-14");
  });

  it("選んだ日付が候補から消えたら未選択と区別し、選び直すまで送信日付を返さない", () => {
    const { result, rerender } = renderFirstEntryDate();
    expect(result.current.selectedDate).toBeNull();

    act(() => {
      result.current.selectDate("2026-12-07");
    });
    expect(result.current.selectedDate).toBe("2026-12-07");
    expect(result.current.displayedDate).toBe("2026-12-07");
    expect(result.current.canSaveDate).toBe(true);

    rerender({
      dateOptions: [{ isoDate: "2026-12-14", label: "12/14（月）今日" }],
      defaultDate: "2026-12-14",
    });

    expect(result.current.selectedDate).toBe("2026-12-07");
    expect(result.current.isSelectedDateStale).toBe(true);
    expect(result.current.displayedDate).toBe("");
    expect(result.current.canSaveDate).toBe(false);
    expect(result.current.staleDateHelperText).toBe("日付を選び直すと保存できます");
    expect(confirmDate(result)).toBeNull();

    act(() => {
      result.current.selectDate("2026-12-14");
    });

    expect(result.current.isSelectedDateStale).toBe(false);
    expect(result.current.displayedDate).toBe("2026-12-14");
    expect(result.current.canSaveDate).toBe(true);
    expect(result.current.staleDateHelperText).toBe("");
    expect(confirmDate(result)).toBe("2026-12-14");
  });

  it("未選択で送信直前に今日がずれていたら送信せず同期を求め、同期後は新しい今日で送信できる", () => {
    const resolveDefaultDate = vi.fn(() => "2026-12-09");
    const onDateSyncNeeded = vi.fn();
    const { result, rerender } = renderFirstEntryDate({
      onDateSyncNeeded,
      resolveDefaultDate,
    });

    expect(confirmDate(result)).toBeNull();
    expect(onDateSyncNeeded).toHaveBeenCalledTimes(1);
    expect(result.current.dateNotice).toBe(
      "日付が切り替わりました。日付を確認してもう一度「保存する」を押してください。",
    );

    rerender({
      dateOptions: nextDateOptions,
      defaultDate: "2026-12-09",
      onDateSyncNeeded,
      resolveDefaultDate,
    });

    expect(result.current.displayedDate).toBe("2026-12-09");
    expect(result.current.dateNotice).toBe(
      "日付が切り替わりました。日付を確認してもう一度「保存する」を押してください。",
    );
    expect(confirmDate(result)).toBe("2026-12-09");
    expect(result.current.dateNotice).toBe("");
  });

  it("明示的に選んだ日付は defaultDate が変わっても保持し、送信時の今日ずれ確認をしない", () => {
    const resolveDefaultDate = vi.fn(() => "2026-12-09");
    const onDateSyncNeeded = vi.fn();
    const { result, rerender } = renderFirstEntryDate({
      onDateSyncNeeded,
      resolveDefaultDate,
    });

    act(() => {
      result.current.selectDate("2026-12-07");
    });
    rerender({
      dateOptions: nextDateOptions,
      defaultDate: "2026-12-09",
      onDateSyncNeeded,
      resolveDefaultDate,
    });

    expect(result.current.displayedDate).toBe("2026-12-07");
    expect(confirmDate(result)).toBe("2026-12-07");
    expect(onDateSyncNeeded).not.toHaveBeenCalled();
    expect(result.current.dateNotice).toBe("");
  });
});
