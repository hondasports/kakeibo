import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { formatJapaneseDate } from "../../../utils/date";
import { isDateInMonth } from "../utils/monthlySpendingCalendar";
import type { IncomeItem, ReceiptItem } from "../../summary-shared/types/types";

function scrollToDetailHeading(heading: HTMLElement) {
  const prefersReducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  heading.scrollIntoView?.({
    behavior: prefersReducedMotion ? "auto" : "smooth",
    block: "start",
  });
  heading.focus({ preventScroll: true });
}

/** 月内の選択日付・明細フィルタ・見出しフォーカスを管理する。 */
export function useMonthlyDateSelection({
  month,
  receipts,
  incomes,
}: {
  month: string;
  receipts: ReceiptItem[];
  incomes: IncomeItem[];
}) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // 利用者が日付を選んだ直後だけ true にする。?date= 付きの初回表示や戻る/進むではスクロールしない
  const pendingDetailFocusRef = useRef(false);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);
  const dateQuery = searchParams.get("date");
  const selectedDate = dateQuery !== null && isDateInMonth(dateQuery, month) ? dateQuery : null;
  const visibleReceipts = selectedDate
    ? receipts.filter((receipt) => receipt.date === selectedDate)
    : receipts;
  const visibleIncomes = selectedDate
    ? incomes.filter((income) => income.date === selectedDate)
    : incomes;
  const dateLabel = selectedDate ? formatJapaneseDate(selectedDate) : null;

  useEffect(() => {
    if (dateQuery !== null && selectedDate === null) {
      navigate(`/months/${month}`, { replace: true });
    }
  }, [dateQuery, month, navigate, selectedDate]);

  useEffect(() => {
    const heading = detailHeadingRef.current;
    if (!pendingDetailFocusRef.current || !heading) {
      return;
    }
    pendingDetailFocusRef.current = false;
    scrollToDetailHeading(heading);
  }, [selectedDate]);

  const handleDateSelect = (date: string) => {
    if (date === selectedDate && detailHeadingRef.current) {
      // 同じ日を選び直した場合は URL が変わらず effect も走らないので、その場で移す
      scrollToDetailHeading(detailHeadingRef.current);
    } else {
      pendingDetailFocusRef.current = true;
    }
    navigate(`/months/${month}?date=${date}`);
  };

  return {
    selectedDate,
    visibleReceipts,
    visibleIncomes,
    dateLabel,
    detailHeadingRef,
    handleDateSelect,
  };
}
