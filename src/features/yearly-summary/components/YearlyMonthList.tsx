import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Box, Button, Skeleton, Stack, Typography } from "@mui/material";
import { useReducedMotion } from "framer-motion";
import { Link } from "react-router-dom";
import { formatMonthLabel } from "../../../../lib/domain/common/month";
import { formatYen } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx, motionTransitions, resolveMotionTransition } from "../../ui";
import {
  buildYearlyMonthComparisonRows,
  type YearlyMonthComparisonSource,
} from "../utils/yearlyMonthComparison";

function visibleMonthLabel(month: string) {
  return `${Number(month.slice(5, 7))}月`;
}

const scaleDescription = "支出が最も大きい月を100%として、同じ縮尺で表示しています";

function MonthListHeader() {
  return (
    <Box>
      <Typography component="h2" variant="h6">
        月ごとの支出
      </Typography>
      <Typography sx={{ color: "text.secondary" }} variant="caption">
        {scaleDescription}
      </Typography>
    </Box>
  );
}

export function YearlyMonthList({
  isLoading = false,
  months,
}: {
  isLoading?: boolean;
  months: readonly YearlyMonthComparisonSource[];
}) {
  const rows = buildYearlyMonthComparisonRows(months);
  const maxAmountTextLength = Math.max(
    2,
    ...rows.map((row) => formatYen(row.totalAmountYen).length),
  );
  const amountColumnWidth = `calc(${maxAmountTextLength + 1}ch + 0.5em)`;
  const shouldReduceMotion = useReducedMotion() ?? false;
  const stateTransition = resolveMotionTransition(
    motionTransitions.backgroundColor,
    shouldReduceMotion,
  );

  if (isLoading) {
    return (
      <Stack component="section" spacing={1.25}>
        <MonthListHeader />
        <Stack aria-hidden spacing={0.5}>
          {[0, 1, 2].map((index) => (
            <Skeleton
              animation={false}
              data-testid="yearly-month-list-skeleton"
              height={designTokens.size.buttonMinHeightSp}
              key={index}
              sx={{ borderRadius: designTokens.radius.sm }}
              variant="rectangular"
              width="100%"
            />
          ))}
        </Stack>
      </Stack>
    );
  }

  return (
    <Stack component="section" spacing={1.25}>
      <MonthListHeader />
      <Box
        aria-label="月ごとの支出一覧"
        component="ol"
        role="list"
        sx={{
          display: "grid",
          gap: 0,
          listStyle: "none",
          m: 0,
          p: 0,
        }}
      >
        {rows.map((row) => (
          <Box
            component="li"
            key={row.month}
            sx={{
              borderBottom: "1px solid",
              borderColor: "divider",
              "&:last-child": { borderBottom: 0 },
            }}
          >
            <Button
              aria-label={`${formatMonthLabel(row.month)}、支出${formatYen(
                row.totalAmountYen,
              )}、収入${formatYen(row.totalIncomeYen)}`}
              component={Link}
              fullWidth
              nativeButton={false}
              sx={{
                ...focusVisibleOutlineSx,
                alignItems: "center",
                borderRadius: designTokens.radius.sm,
                color: "text.primary",
                display: "flex",
                gap: { xs: 1, sm: 1.5 },
                justifyContent: "flex-start",
                minHeight: designTokens.size.buttonMinHeightSp,
                px: { xs: 1, sm: 1.5 },
                py: 0.75,
                textAlign: "left",
                textTransform: "none",
                transition: stateTransition,
                "&:hover": {
                  backgroundColor: "var(--color-surface-sunken)",
                },
              }}
              to={`/months/${row.month}`}
              variant="text"
            >
              <Box
                component="span"
                sx={{
                  flexShrink: 0,
                  fontVariantNumeric: "tabular-nums",
                  fontWeight: 700,
                  minWidth: { xs: "2.25rem", sm: "2.75rem" },
                }}
              >
                {visibleMonthLabel(row.month)}
              </Box>
              <Box
                aria-hidden
                component="span"
                data-testid={`yearly-month-track-${row.month}`}
                sx={{
                  backgroundColor: "var(--color-border-track)",
                  borderRadius: designTokens.radius.pill,
                  display: "block",
                  flex: "1 1 0",
                  height: 8,
                  minWidth: 0,
                  overflow: "hidden",
                }}
              >
                <Box
                  component="span"
                  data-testid={`yearly-month-bar-${row.month}`}
                  sx={{
                    backgroundColor: "primary.main",
                    borderRadius: designTokens.radius.pill,
                    display: "block",
                    height: "100%",
                  }}
                  style={{ width: `${row.expenseWidthPercent}%` }}
                />
              </Box>
              <Box
                component="span"
                style={{ width: amountColumnWidth }}
                sx={{
                  flex: "0 1 auto",
                  fontVariantNumeric: "tabular-nums",
                  fontWeight: 700,
                  minWidth: 0,
                  overflowWrap: "anywhere",
                  textAlign: "right",
                }}
              >
                {formatYen(row.totalAmountYen)}
              </Box>
              <ChevronRightIcon sx={{ color: "text.secondary", flexShrink: 0, fontSize: 20 }} />
            </Button>
          </Box>
        ))}
      </Box>
    </Stack>
  );
}
