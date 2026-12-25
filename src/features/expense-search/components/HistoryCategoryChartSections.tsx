import { BarChart } from "@mui/x-charts/BarChart";
import { Box, Button, Stack, Typography } from "@mui/material";
import {
  buildHistoryCategoryBreakdown,
  HISTORY_OTHER_CATEGORY_ID,
} from "../../../../lib/domain/expenseSearch/analytics";
import {
  formatYen,
  formatYenAxisTick,
  formatYenCompact,
} from "../../../../lib/domain/common/currency";
import { valueAxisEndMargin } from "../../../utils/chartAxisLayout";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutlineSx } from "../../ui";

type HistoryChartCategory = ReturnType<typeof buildHistoryCategoryBreakdown>[number];

export type HistoryCategoryChartConfig = {
  axisMaxYen: number;
  chartHeight: number;
  dataset: Array<{ label: string; amount: number }>;
  hasData: boolean;
  hasOtherCategory: boolean;
  topCategories: HistoryChartCategory[];
  totalAmountYen: number;
  valueAxisLabels: string[];
};

/** カテゴリ別支出の横棒グラフを描画する。 */
export function HistoryCategoryBarChart({
  color,
  config,
  isCompact,
  onCategorySelect,
}: {
  color: string;
  config: HistoryCategoryChartConfig;
  isCompact: boolean;
  onCategorySelect?: (categoryId: string) => void;
}) {
  return (
    <Box
      aria-label="カテゴリ別支出グラフ"
      data-chart-height={config.chartHeight}
      role="img"
      sx={{ fontVariantNumeric: "tabular-nums", minWidth: 0, width: "100%" }}
    >
      <BarChart
        borderRadius={6}
        colors={[color]}
        dataset={config.dataset}
        height={config.chartHeight}
        hideLegend
        layout="horizontal"
        margin={{
          bottom: 28,
          left: isCompact ? 78 : 112,
          right: valueAxisEndMargin(config.valueAxisLabels),
          top: 12,
        }}
        onItemClick={(_event, item) => {
          const category = config.topCategories[item.dataIndex];
          if (category !== undefined && category.categoryId !== HISTORY_OTHER_CATEGORY_ID) {
            onCategorySelect?.(category.categoryId);
          }
        }}
        series={[
          {
            dataKey: "amount",
            label: "支出",
            valueFormatter: (value) => formatYenCompact(value ?? 0),
          },
        ]}
        skipAnimation
        xAxis={[
          {
            valueFormatter: (value: number | null) =>
              formatYenAxisTick(value ?? 0, config.axisMaxYen),
          },
        ]}
        yAxis={[{ dataKey: "label", scaleType: "band" }]}
      />
    </Box>
  );
}

/** カテゴリ1件の金額と構成比を返す。 */
function historyCategoryAmountText(category: HistoryChartCategory, totalAmountYen: number) {
  return `${formatYen(category.totalAmountYen)}（${
    totalAmountYen > 0 ? Math.round((category.totalAmountYen / totalAmountYen) * 100) : 0
  }%）`;
}

/** クリック可能なカテゴリ詳細行を表示する。 */
function SelectableHistoryCategoryRow({
  amountText,
  category,
  onCategorySelect,
}: {
  amountText: string;
  category: HistoryChartCategory;
  onCategorySelect: (categoryId: string) => void;
}) {
  return (
    <Button
      aria-label={`カテゴリ「${category.categoryName}」で絞り込む。${amountText}`}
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
      <Typography sx={{ minWidth: 0, overflowWrap: "anywhere" }} variant="body2">
        {category.categoryName}
      </Typography>
      <Typography
        sx={{
          color: "text.secondary",
          flexShrink: 0,
          fontVariantNumeric: "tabular-nums",
          ml: 1,
          whiteSpace: "nowrap",
        }}
        variant="body2"
      >
        {amountText}
      </Typography>
    </Button>
  );
}

/** クリック不可のカテゴリ詳細行を表示する。 */
function StaticHistoryCategoryRow({
  amountText,
  category,
}: {
  amountText: string;
  category: HistoryChartCategory;
}) {
  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        alignItems: "center",
        justifyContent: "space-between",
        minHeight: designTokens.size.buttonMinHeightSp,
      }}
    >
      <Typography sx={{ minWidth: 0, overflowWrap: "anywhere" }} variant="body2">
        {category.categoryName}
      </Typography>
      <Typography
        sx={{
          color: "text.secondary",
          flexShrink: 0,
          fontVariantNumeric: "tabular-nums",
          ml: 1,
          whiteSpace: "nowrap",
        }}
        variant="body2"
      >
        {amountText}
      </Typography>
    </Stack>
  );
}

/** カテゴリ別支出の金額・構成比一覧を表示する。 */
export function HistoryCategoryDetailList({
  config,
  onCategorySelect,
}: {
  config: HistoryCategoryChartConfig;
  onCategorySelect?: (categoryId: string) => void;
}) {
  if (!config.hasData) return null;
  return (
    <Stack aria-label="カテゴリ別支出の詳細" spacing={0.5} sx={{ mt: 1 }}>
      {config.topCategories.map((category) => {
        const selectable =
          onCategorySelect !== undefined && category.categoryId !== HISTORY_OTHER_CATEGORY_ID;
        const amountText = historyCategoryAmountText(category, config.totalAmountYen);
        return selectable ? (
          <SelectableHistoryCategoryRow
            amountText={amountText}
            category={category}
            key={category.categoryId}
            onCategorySelect={onCategorySelect}
          />
        ) : (
          <StaticHistoryCategoryRow
            amountText={amountText}
            category={category}
            key={category.categoryId}
          />
        );
      })}
    </Stack>
  );
}

/** カテゴリ絞り込み操作の補足を表示する。 */
export function HistoryCategorySelectionHint({
  config,
  onCategorySelect,
}: {
  config: HistoryCategoryChartConfig;
  onCategorySelect?: (categoryId: string) => void;
}) {
  if (!config.hasData || !onCategorySelect) return null;
  return (
    <Typography sx={{ color: "text.secondary" }} variant="caption">
      棒または一覧の行をクリックすると、そのカテゴリで絞り込めます
      {config.hasOtherCategory ? "（その他を除く）" : ""}
    </Typography>
  );
}

/** カテゴリ別支出データがない状態を表示する。 */
export function HistoryCategoryChartEmpty() {
  return (
    <Typography
      sx={{ color: "text.secondary" }}
      data-testid="history-category-chart-empty"
      variant="body2"
    >
      カテゴリ別の支出データがあると表示されます
    </Typography>
  );
}
