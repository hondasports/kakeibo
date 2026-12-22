import { Box, LinearProgress, Skeleton, Stack, Typography } from "@mui/material";
import { currencyFormatter } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { AnimatedCounter } from "../../ui";
import type { CategorySummary } from "../types/types";
import { SummarySurfaceFrame, type SummarySurface } from "./SummarySurface";

type CategoryBreakdownCardProps = {
  byCategory: CategorySummary[];
  count: number;
  dataTestId?: string;
  emptyMessage?: string;
  isLoading: boolean;
  scopeLabel?: string;
  showAmountHeader?: boolean;
  showPercentage?: boolean;
  title?: string;
  totalAmountYen: number;
  animated?: boolean;
  surface?: SummarySurface;
};

type CategoryBreakdownContentProps = Omit<
  CategoryBreakdownCardProps,
  "animated" | "dataTestId" | "showAmountHeader" | "surface"
> & {
  animated: boolean;
  showAmountHeader: boolean;
};

function CategorySkeleton({ animated }: { animated: boolean }) {
  return <Skeleton animation={animated ? "pulse" : false} height={32} variant="text" />;
}

function CategoryNumber({
  animated,
  suffix,
  value,
}: {
  animated: boolean;
  suffix: string;
  value: number;
}) {
  if (animated) {
    return <AnimatedCounter value={value} suffix={suffix} />;
  }
  return <>{`${currencyFormatter.format(value)}${suffix}`}</>;
}

function CategoryBreakdownContent({
  byCategory,
  count,
  emptyMessage = "まだ支出がありません",
  isLoading,
  scopeLabel,
  showPercentage = false,
  title = "カテゴリ別",
  totalAmountYen,
  animated,
  showAmountHeader,
}: CategoryBreakdownContentProps) {
  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}>
        <Stack spacing={0.25} sx={{ minWidth: 0 }}>
          <Typography component="h2" variant="h6">
            {title}
          </Typography>
          {scopeLabel && (
            <Typography sx={{ color: "text.secondary" }} variant="caption">
              {scopeLabel}
            </Typography>
          )}
        </Stack>
        {showAmountHeader && (
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            金額 (円)
          </Typography>
        )}
      </Stack>

      {isLoading ? (
        <>
          <CategorySkeleton animated={animated} />
          <CategorySkeleton animated={animated} />
          <CategorySkeleton animated={animated} />
        </>
      ) : count === 0 ? (
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          {emptyMessage}
        </Typography>
      ) : (
        <Box
          aria-label={`${title}の内訳`}
          component="ul"
          role="list"
          sx={{ display: "grid", gap: 1.5, listStyle: "none", m: 0, p: 0 }}
        >
          {byCategory.map((category) => {
            const percentage =
              totalAmountYen > 0 ? Math.round((category.totalAmountYen / totalAmountYen) * 100) : 0;

            return (
              <Box component="li" key={category.categoryId}>
                <Stack spacing={0.75}>
                  <Box
                    sx={{
                      alignItems: "center",
                      display: "flex",
                      gap: 1,
                      justifyContent: "space-between",
                      minWidth: 0,
                    }}
                  >
                    <Box sx={{ alignItems: "center", display: "flex", gap: 1, minWidth: 0 }}>
                      <Box
                        aria-hidden
                        sx={{
                          backgroundColor: category.categoryColor,
                          borderRadius: "50%",
                          flexShrink: 0,
                          height: 10,
                          width: 10,
                        }}
                      />
                      <Typography sx={{ minWidth: 0, overflowWrap: "anywhere" }} variant="body2">
                        {category.categoryName}
                      </Typography>
                      <Typography sx={{ color: "text.secondary", flexShrink: 0 }} variant="caption">
                        <CategoryNumber animated={animated} suffix="件" value={category.count} />
                      </Typography>
                    </Box>
                    <Typography
                      sx={{
                        flexShrink: 1,
                        fontVariantNumeric: "tabular-nums",
                        fontWeight: 700,
                        minWidth: 0,
                        overflowWrap: "anywhere",
                        textAlign: "right",
                      }}
                      variant="body2"
                    >
                      <CategoryNumber
                        animated={animated}
                        suffix="円"
                        value={category.totalAmountYen}
                      />
                      {showPercentage && ` (${percentage}%)`}
                    </Typography>
                  </Box>
                  {totalAmountYen > 0 && (
                    <LinearProgress
                      aria-label={`${category.categoryName}の割合`}
                      sx={{
                        backgroundColor: "var(--color-border-track)",
                        borderRadius: designTokens.radius.pill,
                        height: 6,
                        "& .MuiLinearProgress-bar": {
                          backgroundColor: category.categoryColor,
                          borderRadius: designTokens.radius.pill,
                          transition: "none",
                        },
                      }}
                      value={percentage}
                      variant="determinate"
                    />
                  )}
                </Stack>
              </Box>
            );
          })}
        </Box>
      )}
    </Stack>
  );
}

export function CategoryBreakdownCard({
  surface = "panel",
  animated,
  dataTestId,
  showAmountHeader,
  showPercentage = false,
  ...contentProps
}: CategoryBreakdownCardProps) {
  const isAnimated = animated ?? surface !== "flat";
  const resolvedShowAmountHeader = showAmountHeader ?? (showPercentage && surface !== "flat");

  return (
    <SummarySurfaceFrame
      contentSx={{ p: 2.5 }}
      dataTestId={dataTestId}
      flatComponent="section"
      surface={surface}
    >
      <CategoryBreakdownContent
        {...contentProps}
        animated={isAnimated}
        showAmountHeader={resolvedShowAmountHeader}
        showPercentage={showPercentage}
      />
    </SummarySurfaceFrame>
  );
}
