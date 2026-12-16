import { Box, LinearProgress, Skeleton, Stack, Typography } from "@mui/material";
import { formatYen } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { AnimatedCounter } from "../../ui";
import type { CategorySummary } from "../types/types";
import { SummarySurfaceFrame, type SummarySurface } from "./SummarySurface";

type CategoryBreakdownContentProps = {
  byCategory: CategorySummary[];
  count: number;
  emptyMessage?: string;
  isLoading: boolean;
  scopeLabel?: string;
  showPercentage?: boolean;
  title?: string;
  totalAmountYen: number;
};

type CategoryBreakdownCardProps = CategoryBreakdownContentProps & {
  surface?: SummarySurface;
};

function PanelCategoryBreakdownContent({
  byCategory,
  count,
  emptyMessage = "まだ支出がありません",
  isLoading,
  scopeLabel,
  showPercentage = false,
  title = "カテゴリ別",
  totalAmountYen,
}: CategoryBreakdownContentProps) {
  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}>
        <Stack spacing={0.25} sx={{ minWidth: 0 }}>
          <Typography component="h2" variant="h6">
            {title}
          </Typography>
          {scopeLabel && (
            <Typography color="text.secondary" variant="caption">
              {scopeLabel}
            </Typography>
          )}
        </Stack>
        {showPercentage && (
          <Typography color="text.secondary" variant="body2">
            金額 (円)
          </Typography>
        )}
      </Stack>

      {isLoading ? (
        <>
          <Skeleton variant="text" height={32} />
          <Skeleton variant="text" height={32} />
          <Skeleton variant="text" height={32} />
        </>
      ) : count === 0 ? (
        <Typography color="text.secondary" variant="body2">
          {emptyMessage}
        </Typography>
      ) : (
        <Stack spacing={1.5}>
          {byCategory.map((cat) => {
            const percentage =
              totalAmountYen > 0 ? Math.round((cat.totalAmountYen / totalAmountYen) * 100) : 0;

            return (
              <Stack key={cat.categoryId} spacing={0.75}>
                <Stack
                  direction="row"
                  sx={{ justifyContent: "space-between", alignItems: "center", gap: 1 }}
                >
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
                    <Box
                      sx={{
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        backgroundColor: cat.categoryColor,
                        flexShrink: 0,
                      }}
                    />
                    <Typography variant="body2">{cat.categoryName}</Typography>
                    <Typography color="text.secondary" variant="caption">
                      <AnimatedCounter value={cat.count} suffix="件" />
                    </Typography>
                  </Stack>
                  <Typography sx={{ fontWeight: 700, flexShrink: 0 }} variant="body2">
                    {showPercentage ? (
                      <>
                        <AnimatedCounter value={cat.totalAmountYen} suffix="円" />
                        {` (${percentage}%)`}
                      </>
                    ) : (
                      <AnimatedCounter value={cat.totalAmountYen} suffix="円" />
                    )}
                  </Typography>
                </Stack>
                {totalAmountYen > 0 && (
                  <LinearProgress
                    aria-label={`${cat.categoryName}の割合`}
                    value={percentage}
                    variant="determinate"
                    sx={{
                      height: 6,
                      borderRadius: 999,
                      backgroundColor: "var(--color-border-track)",
                      "& .MuiLinearProgress-bar": {
                        backgroundColor: cat.categoryColor,
                        borderRadius: 999,
                      },
                    }}
                  />
                )}
              </Stack>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}

function FlatCategoryBreakdownContent({
  byCategory,
  count,
  emptyMessage = "まだ支出がありません",
  isLoading,
  scopeLabel,
  showPercentage = false,
  title = "カテゴリ別",
  totalAmountYen,
}: CategoryBreakdownContentProps) {
  return (
    <Stack spacing={1.5}>
      {scopeLabel ? (
        <Stack spacing={0.25} sx={{ minWidth: 0 }}>
          <Typography component="h2" variant="h6">
            {title}
          </Typography>
          <Typography color="text.secondary" variant="caption">
            {scopeLabel}
          </Typography>
        </Stack>
      ) : (
        <Typography component="h2" variant="h6">
          {title}
        </Typography>
      )}
      {isLoading ? (
        <>
          <Skeleton animation={false} height={32} variant="text" />
          <Skeleton animation={false} height={32} variant="text" />
          <Skeleton animation={false} height={32} variant="text" />
        </>
      ) : count === 0 ? (
        <Typography color="text.secondary" variant="body2">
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
                      <Typography color="text.secondary" sx={{ flexShrink: 0 }} variant="caption">
                        {category.count}件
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
                      {showPercentage
                        ? `${formatYen(category.totalAmountYen)} (${percentage}%)`
                        : formatYen(category.totalAmountYen)}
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

export function CategoryBreakdownCard({ surface, ...contentProps }: CategoryBreakdownCardProps) {
  return (
    <SummarySurfaceFrame contentSx={{ p: 2.5 }} flatComponent="section" surface={surface}>
      {surface === "flat" ? (
        <FlatCategoryBreakdownContent {...contentProps} />
      ) : (
        <PanelCategoryBreakdownContent {...contentProps} />
      )}
    </SummarySurfaceFrame>
  );
}
