import { Box, LinearProgress, Skeleton, Stack, Typography } from "@mui/material";
import { formatYen } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import type { CategorySummary } from "../../summary-shared/types/types";

function CategorySkeleton() {
  return <Skeleton animation={false} height={32} variant="text" />;
}

export function YearlyCategoryBreakdown({
  byCategory,
  count,
  emptyMessage = "この年の支出はまだありません",
  isLoading,
  showPercentage = false,
  title = "年間の支出カテゴリ",
  totalAmountYen,
}: {
  byCategory: CategorySummary[];
  count: number;
  emptyMessage?: string;
  isLoading: boolean;
  showPercentage?: boolean;
  title?: string;
  totalAmountYen: number;
}) {
  return (
    <Stack component="section" spacing={1.5}>
      <Typography component="h2" variant="h6">
        {title}
      </Typography>
      {isLoading ? (
        <>
          <CategorySkeleton />
          <CategorySkeleton />
          <CategorySkeleton />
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
