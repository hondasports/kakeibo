import { useState } from "react";

export type FirstEntryDateOption = { isoDate: string; label: string };

const WEEK_DATE_PENDING_NOTICE = "今週の日付を更新しています。更新が終わると保存できます。";
const DATE_SYNC_NOTICE =
  "日付が切り替わりました。日付を確認してもう一度「保存する」を押してください。";
const STALE_DATE_HELPER_TEXT = "日付を選び直すと保存できます";

type UseFirstEntryDateArgs = {
  dateOptions: readonly FirstEntryDateOption[];
  defaultDate: string;
  isWeekUpdating?: boolean;
  resolveDefaultDate?: () => string;
  onDateSyncNeeded?: () => void;
};

/**
 * 今日の1件の日付選択を管理する。
 * 表示中の日付と送信する日付を一致させ、週の切り替わりで無効になった選択を未選択と区別する。
 */
export function useFirstEntryDate({
  dateOptions,
  defaultDate,
  isWeekUpdating = false,
  resolveDefaultDate,
  onDateSyncNeeded,
}: UseFirstEntryDateArgs) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dateSyncNotice, setDateSyncNotice] = useState("");

  const hasOption = (isoDate: string) => dateOptions.some((option) => option.isoDate === isoDate);
  const isSelectedDateValid = selectedDate !== null && hasOption(selectedDate);
  const isSelectedDateStale = selectedDate !== null && !isSelectedDateValid;
  const isDefaultDateValid = hasOption(defaultDate);
  const isWeekDatePending = isWeekUpdating || (selectedDate === null && !isDefaultDateValid);
  const displayedDate =
    isWeekDatePending || isSelectedDateStale
      ? ""
      : isSelectedDateValid
        ? selectedDate
        : defaultDate;
  const canSaveDate = !isWeekDatePending && !isSelectedDateStale;

  const selectDate = (isoDate: string) => {
    if (!isoDate) return;
    setSelectedDate(isoDate);
    setDateSyncNotice("");
  };

  const clearDateSyncNotice = () => setDateSyncNotice("");

  const confirmDateForSubmit = () => {
    if (!displayedDate || !hasOption(displayedDate)) return null;
    if (selectedDate === null && resolveDefaultDate) {
      const latestDefaultDate = resolveDefaultDate();
      if (latestDefaultDate !== displayedDate) {
        setDateSyncNotice(DATE_SYNC_NOTICE);
        onDateSyncNeeded?.();
        return null;
      }
    }
    setDateSyncNotice("");
    return displayedDate;
  };

  return {
    canSaveDate,
    clearDateSyncNotice,
    confirmDateForSubmit,
    dateNotice: isWeekDatePending ? WEEK_DATE_PENDING_NOTICE : dateSyncNotice,
    displayedDate,
    isSelectedDateStale,
    isWeekDatePending,
    selectDate,
    selectedDate,
    staleDateHelperText: !isWeekDatePending && isSelectedDateStale ? STALE_DATE_HELPER_TEXT : "",
  };
}
