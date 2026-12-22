import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Box, Button, Skeleton, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { ReceiptRow } from "./ReceiptRow";
import type { IncomeItem, ReceiptDateFormat } from "../types/types";
import { incomeItemToReceiptItem } from "../types/types";

/** 収入一覧を表示順に並べる。 */
export function orderIncomeItems({
  incomes,
  preserveOrder,
}: {
  incomes: IncomeItem[];
  preserveOrder?: boolean;
}) {
  return preserveOrder
    ? incomes
    : incomes
        .map((income, index) => ({ income, index }))
        .sort((a, b) => b.income.date.localeCompare(a.income.date) || b.index - a.index)
        .map(({ income }) => income);
}

/** 収入一覧の読み込み中placeholderを表示する。 */
export function IncomeListLoadingRows() {
  return (
    <>
      <Skeleton variant="text" height={40} />
      <Skeleton variant="text" height={40} />
      <Skeleton variant="text" height={40} />
    </>
  );
}

/** 収入一覧の表ヘッダを表示する。 */
function IncomeListHeader({ hasRowActions }: { hasRowActions: boolean }) {
  return (
    <Box className="receipt-list-header receipt-list-header--income" role="row">
      <span role="columnheader">日付</span>
      <span role="columnheader">内容</span>
      <span role="columnheader">金額（円）</span>
      <span role="columnheader">メモ</span>
      {hasRowActions && <span role="columnheader">操作</span>}
    </Box>
  );
}

/** 表示対象の収入行を一覧表示する。 */
export function IncomeListRows({
  dateFormat,
  hasRowActions,
  onDeleteIncome,
  onEditIncome,
  visibleIncomes,
  weekSummaryPath,
}: {
  dateFormat: ReceiptDateFormat;
  hasRowActions: boolean;
  onDeleteIncome?: (income: IncomeItem) => void;
  onEditIncome?: (income: IncomeItem) => void;
  visibleIncomes: IncomeItem[];
  weekSummaryPath?: (date: string) => string;
}) {
  return (
    <>
      <IncomeListHeader hasRowActions={hasRowActions} />
      {visibleIncomes.map((income) => {
        const receipt = incomeItemToReceiptItem(income);
        return (
          <ReceiptRow
            key={income._id}
            dateFormat={dateFormat}
            receipt={receipt}
            showCategory={false}
            onDelete={onDeleteIncome ? () => onDeleteIncome(income) : undefined}
            onEdit={onEditIncome ? () => onEditIncome(income) : undefined}
            weekSummaryPath={weekSummaryPath}
          />
        );
      })}
    </>
  );
}

/** 収入一覧の状態に応じた内容を表示する。 */
export function IncomeListContent({
  count,
  dateFormat,
  emptyMessage,
  hasRowActions,
  isLoading,
  onDeleteIncome,
  onEditIncome,
  visibleIncomes,
  weekSummaryPath,
}: {
  count: number;
  dateFormat: ReceiptDateFormat;
  emptyMessage: string;
  hasRowActions: boolean;
  isLoading: boolean;
  onDeleteIncome?: (income: IncomeItem) => void;
  onEditIncome?: (income: IncomeItem) => void;
  visibleIncomes: IncomeItem[];
  weekSummaryPath?: (date: string) => string;
}) {
  if (isLoading) return <IncomeListLoadingRows />;
  if (count === 0) {
    return (
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        {emptyMessage}
      </Typography>
    );
  }
  return (
    <IncomeListRows
      dateFormat={dateFormat}
      hasRowActions={hasRowActions}
      onDeleteIncome={onDeleteIncome}
      onEditIncome={onEditIncome}
      visibleIncomes={visibleIncomes}
      weekSummaryPath={weekSummaryPath}
    />
  );
}

/** 収入一覧の折りたたみ状態を切り替える。 */
export function IncomeListExpandButton({
  expanded,
  listId,
  remainingCount,
  onToggle,
}: {
  expanded: boolean;
  listId: string;
  remainingCount: number;
  onToggle: () => void;
}) {
  return (
    <Button
      aria-controls={listId}
      aria-expanded={expanded}
      endIcon={<ExpandMoreIcon />}
      onClick={onToggle}
      sx={{
        alignSelf: "center",
        minHeight: designTokens.size.buttonMinHeightSp,
        minWidth: 204,
        ...(expanded && { "& .MuiButton-endIcon": { transform: "rotate(180deg)" } }),
      }}
      variant="outlined"
    >
      {expanded ? "閉じる" : `さらに${remainingCount}件を見る`}
    </Button>
  );
}
