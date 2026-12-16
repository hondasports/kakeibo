import { useId, useState } from "react";
import { Box, Stack, Typography } from "@mui/material";
import type { IncomeItem, ReceiptDateFormat } from "../types/types";
import {
  IncomeListContent,
  IncomeListExpandButton,
  orderIncomeItems,
} from "./IncomeListCardSections";
import { SummarySurfaceFrame, type SummarySurface } from "./SummarySurface";

export function IncomeListCard({
  count,
  dateFormat = "monthDay",
  emptyMessage = "まだ収入がありません",
  isLoading,
  incomes,
  listAriaLabel = "週次サマリーの収入一覧",
  onDeleteIncome,
  onEditIncome,
  weekSummaryPath,
  preserveOrder,
  surface,
}: {
  count: number;
  dateFormat?: ReceiptDateFormat;
  emptyMessage?: string;
  isLoading: boolean;
  incomes: IncomeItem[];
  listAriaLabel?: string;
  onDeleteIncome?: (income: IncomeItem) => void;
  onEditIncome?: (income: IncomeItem) => void;
  /** true のとき入力順をそのまま表示する。検索結果のようにサーバー側で並び順が決まっている場合に使う */
  preserveOrder?: boolean;
  weekSummaryPath?: (date: string) => string;
  surface?: SummarySurface;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  // 週次サマリーへの導線は日付のリンクで出すので、操作列の要否には数えない
  const hasRowActions = Boolean(onEditIncome || onDeleteIncome);
  const orderedIncomes = orderIncomeItems({ incomes, preserveOrder });
  const visibleIncomes = expanded ? orderedIncomes : orderedIncomes.slice(0, 5);
  const remainingCount = Math.max(incomes.length - visibleIncomes.length, 0);

  return (
    <SummarySurfaceFrame
      className="weekly-income-panel"
      contentClassName="income-list-card-content"
      contentSx={{ p: 2.5 }}
      surface={surface}
    >
      <Stack spacing={2}>
        <Typography component="h2" variant="h6">
          収入一覧（{count}件）
        </Typography>

        <Box
          aria-label={listAriaLabel}
          id={listId}
          className={`receipt-list receipt-list--income${hasRowActions ? "" : " receipt-list--no-actions"}${dateFormat === "yearMonthDay" ? " receipt-list--with-year" : ""}`}
          role={!isLoading && count > 0 ? "table" : undefined}
        >
          <IncomeListContent
            count={count}
            dateFormat={dateFormat}
            emptyMessage={emptyMessage}
            hasRowActions={hasRowActions}
            isLoading={isLoading}
            onDeleteIncome={onDeleteIncome}
            onEditIncome={onEditIncome}
            visibleIncomes={visibleIncomes}
            weekSummaryPath={weekSummaryPath}
          />
        </Box>
        {!isLoading && count > 0 && (remainingCount > 0 || expanded) && (
          <IncomeListExpandButton
            expanded={expanded}
            listId={listId}
            remainingCount={remainingCount}
            onToggle={() => setExpanded((current) => !current)}
          />
        )}
      </Stack>
    </SummarySurfaceFrame>
  );
}
