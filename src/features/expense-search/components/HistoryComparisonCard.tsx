import { Box, Button, Stack, Typography } from "@mui/material";
import type { HistoryComparison } from "../../../../lib/domain/expenseSearch/analytics";
import { formatSignedYen } from "../../../../lib/domain/common/currency";
import { formatDateForDisplay } from "../../../utils/date";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";
import { ExpenseSearchSection } from "./ExpenseSearchSection";
import { formatNullableSignedPercent } from "./historyFormat";

function formatRange(startDate: string, endDate: string): string {
  return `${formatDateForDisplay(startDate)}〜${formatDateForDisplay(endDate)}`;
}

export function HistoryComparisonCard({
  comparison,
  onCategorySelect,
}: {
  comparison: HistoryComparison | null;
  onCategorySelect?: (categoryId: string) => void;
}) {
  if (comparison === null) {
    return null;
  }

  return (
    <ExpenseSearchSection
      dataTestId="history-comparison"
      description={`今期 ${formatRange(comparison.currentStartDate, comparison.currentEndDate)} ／ 前期 ${formatRange(comparison.previousStartDate, comparison.previousEndDate)}`}
      title="前期間との比較"
    >
      {!comparison.hasPreviousData ? (
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          比較できる前期間のデータがありません
        </Typography>
      ) : (
        <Stack spacing={{ xs: 1.5, md: 2 }}>
          <Box
            sx={{
              display: "grid",
              gap: { xs: 1.5, sm: 2 },
              gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" },
            }}
          >
            <Metric label="支出の増減" value={formatSignedYen(comparison.diffExpenseYen)} />
            <Metric label="収入の増減" value={formatSignedYen(comparison.diffIncomeYen)} />
            <Metric label="収支の増減" value={formatSignedYen(comparison.diffNetYen)} />
          </Box>
          {comparison.categoryChanges.length > 0 ? (
            <Stack spacing={0.75}>
              <Typography component="h3" variant="subtitle2">
                カテゴリ別の変化
              </Typography>
              {comparison.categoryChanges.map((category) => {
                const content = (
                  <>
                    <Typography
                      component="span"
                      sx={{ minWidth: 0, overflowWrap: "anywhere" }}
                      variant="body2"
                    >
                      {category.categoryName}
                    </Typography>
                    <Typography
                      component="span"
                      sx={{
                        color: "text.secondary",
                        flexShrink: 0,
                        fontVariantNumeric: "tabular-nums",
                        ml: 1,
                        whiteSpace: "nowrap",
                      }}
                      variant="body2"
                    >
                      {formatSignedYen(category.diffAmountYen)}（
                      {formatNullableSignedPercent(category.diffRatePercent)}）
                    </Typography>
                  </>
                );

                return onCategorySelect ? (
                  <Button
                    key={category.categoryId}
                    onClick={() => onCategorySelect(category.categoryId)}
                    sx={{
                      justifyContent: "space-between",
                      minHeight: designTokens.size.buttonMinHeightSp,
                      textAlign: "left",
                      textTransform: "none",
                      ...focusVisibleOutlineSx,
                    }}
                    variant="text"
                  >
                    {content}
                  </Button>
                ) : (
                  <Stack
                    direction="row"
                    key={category.categoryId}
                    spacing={1}
                    sx={{
                      alignItems: "center",
                      justifyContent: "space-between",
                      minHeight: designTokens.size.buttonMinHeightSp,
                    }}
                  >
                    {content}
                  </Stack>
                );
              })}
            </Stack>
          ) : null}
        </Stack>
      )}
    </ExpenseSearchSection>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Stack aria-label={label} role="group" spacing={0.5} sx={{ minWidth: 0 }}>
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        {label}
      </Typography>
      <Typography
        component="strong"
        sx={{
          display: "block",
          fontVariantNumeric: "tabular-nums",
          fontWeight: 700,
          overflowWrap: "anywhere",
          typography: { xs: "h6", md: "h5" },
        }}
      >
        {value}
      </Typography>
    </Stack>
  );
}
