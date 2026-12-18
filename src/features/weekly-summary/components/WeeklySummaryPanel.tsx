import { useMemo, useRef, useState } from "react";
import { Alert, Box, Button, Skeleton, Stack, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { WeeklyTrendChart } from "./WeeklyTrendChart";
import {
  ReceiptListCard,
  type ReceiptListFocusTarget,
} from "../../summary-shared/components/ReceiptListCard";
import { IncomeListCard } from "../../summary-shared/components/IncomeListCard";
import { CategoryBreakdownCard } from "../../summary-shared/components/CategoryBreakdownCard";
import { SummaryMetricsPanel } from "./SummaryMetricsPanel";
import type { WeeklySummaryPanelProps } from "../types/types";
import { calcWeeklySummaryPrevWeekDiff } from "../utils/prevWeekComparison";
import {
  incomeItemToReceiptItem,
  type IncomeItem,
  type ReceiptItem,
} from "../../summary-shared/types/types";
import { buildOrderedReceiptGroups } from "../../summary-shared/components/receiptListModel";
import { QuietInteractionThemeProvider } from "../../ui";
import {
  buildWeekBandDays,
  getWeekEndDate,
  useJapanToday,
  WeekWeatherBand,
  type WeekBandDay,
} from "../../week";

function mapIncomeHandler(
  handler: ((receipt: ReceiptItem) => void) | undefined,
): ((income: IncomeItem) => void) | undefined {
  return handler ? (income) => handler(incomeItemToReceiptItem(income)) : undefined;
}

export function WeeklySummaryPanel({
  count,
  totalAmountYen,
  totalIncomeYen = 0,
  incomeCount = 0,
  byCategory,
  prevWeekTotalAmountYen,
  receipts,
  incomes = [],
  isLoading = false,
  weeklyExpenseTrend,
  fourWeeksStatus,
  onTrendRetry,
  onDeleteReceipt,
  onCopyReceipt,
  onEditReceipt,
  weekStartDate,
  selectionEnabled = false,
  selectedCount,
  limitMessage,
  previewCategory,
  saving,
  isSelected,
  onToggleSelection,
  onSelectVisible,
  onDeselectVisible,
  onClearSelection,
  onBulkChangeCategory,
  onBulkDelete,
}: WeeklySummaryPanelProps) {
  const trendStatus = fourWeeksStatus ?? (weeklyExpenseTrend === undefined ? "pending" : "success");
  const targetWeek = weeklyExpenseTrend?.items.at(-1);
  const fallbackPreviousDiff = calcWeeklySummaryPrevWeekDiff(
    totalAmountYen,
    prevWeekTotalAmountYen,
  );
  const previousDiff = targetWeek ? targetWeek.previousDiff : fallbackPreviousDiff;
  const theme = useTheme();
  const isCompact = !useMediaQuery(theme.breakpoints.up("md"));
  const today = useJapanToday();
  const weekBandDays = useMemo(
    () =>
      buildWeekBandDays({
        weekStartDate,
        weekEndDate: getWeekEndDate(weekStartDate),
        today,
        expenses: receipts,
      }),
    [receipts, today, weekStartDate],
  );
  const firstReceiptGroupKeyByDate = useMemo(() => {
    const keys = new Map<string, string>();
    for (const group of buildOrderedReceiptGroups(receipts)) {
      for (const item of group.items) {
        if (!keys.has(item.date)) {
          keys.set(item.date, group.id);
        }
      }
    }
    return keys;
  }, [receipts]);
  const focusRequestIdRef = useRef(0);
  const [receiptFocusTarget, setReceiptFocusTarget] = useState<ReceiptListFocusTarget | null>(null);
  const [focusTargetWeekStartDate, setFocusTargetWeekStartDate] = useState(weekStartDate);
  if (focusTargetWeekStartDate !== weekStartDate) {
    setFocusTargetWeekStartDate(weekStartDate);
    setReceiptFocusTarget(null);
  }

  const handleWeekBandDaySelect = (day: WeekBandDay) => {
    const key = firstReceiptGroupKeyByDate.get(day.isoDate);
    if (!key) return;
    focusRequestIdRef.current += 1;
    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setReceiptFocusTarget({
      key,
      requestId: focusRequestIdRef.current,
      scrollBehavior: prefersReducedMotion ? "auto" : "smooth",
    });
  };

  return (
    <QuietInteractionThemeProvider>
      <Stack className="weekly-summary-panel" spacing={2.5}>
        {isLoading ? (
          <Skeleton
            aria-label="今週の記録を読み込み中"
            height={isCompact ? 88 : 120}
            sx={{ borderRadius: 1 }}
            variant="rectangular"
          />
        ) : (
          <WeekWeatherBand
            days={weekBandDays}
            showTotals={!isCompact}
            onDaySelect={handleWeekBandDaySelect}
          />
        )}
        <SummaryMetricsPanel
          averageRate={targetWeek?.averageRate ?? null}
          isLoading={isLoading || trendStatus === "pending"}
          previousDiff={previousDiff}
          totalAmountYen={totalAmountYen}
          totalIncomeYen={totalIncomeYen}
        />

        <Box className="weekly-summary-analysis-grid">
          {trendStatus === "error" ? (
            <Stack className="weekly-trend-panel weekly-trend-panel-content" spacing={1.5}>
              <Alert severity="error" variant="outlined">
                週別支出推移を読み込めませんでした。
              </Alert>
              {onTrendRetry && (
                <Button onClick={onTrendRetry} sx={{ alignSelf: "flex-start" }} variant="outlined">
                  再試行
                </Button>
              )}
            </Stack>
          ) : (
            weeklyExpenseTrend !== null && (
              <WeeklyTrendChart
                chartData={weeklyExpenseTrend}
                isLoading={weeklyExpenseTrend === undefined}
              />
            )
          )}
          <CategoryBreakdownCard
            byCategory={byCategory}
            count={count}
            dataTestId="weekly-category-breakdown"
            isLoading={isLoading}
            showPercentage
            surface="flat"
            totalAmountYen={totalAmountYen}
          />
        </Box>

        <ReceiptListCard
          key={`expense-${weekStartDate}`}
          count={count}
          focusTarget={receiptFocusTarget}
          isLoading={isLoading}
          receipts={receipts}
          onDeleteReceipt={onDeleteReceipt}
          onCopyReceipt={onCopyReceipt}
          onEditReceipt={onEditReceipt}
          isSelected={isSelected}
          limitMessage={limitMessage}
          previewCategory={previewCategory}
          saving={saving}
          selectedCount={selectedCount}
          selectionEnabled={selectionEnabled}
          onBulkChangeCategory={onBulkChangeCategory}
          onBulkDelete={onBulkDelete}
          onClearSelection={onClearSelection}
          onDeselectVisible={onDeselectVisible}
          onSelectVisible={onSelectVisible}
          onToggleSelection={onToggleSelection}
          surface="flat"
        />

        <IncomeListCard
          key={`income-${weekStartDate}`}
          count={incomeCount}
          incomes={incomes}
          isLoading={isLoading}
          onDeleteIncome={mapIncomeHandler(onDeleteReceipt)}
          onEditIncome={mapIncomeHandler(onEditReceipt)}
          surface="flat"
        />
      </Stack>
    </QuietInteractionThemeProvider>
  );
}
