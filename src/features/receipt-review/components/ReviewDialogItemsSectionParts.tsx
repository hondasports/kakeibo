import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Alert, Button, Stack, Typography } from "@mui/material";
import type { ReviewGuidanceItem } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";
import { ReviewItemCard } from "./ReviewItemCard";
import { ReviewItemRow } from "./ReviewItemRow";
import type { ReviewDialogItemsSectionProps } from "./ReviewDialogItemsSection";

export function ReviewItemsCollapseControl({
  categoryName,
  controlsId,
  expanded,
  itemCount,
  onToggle,
}: {
  categoryName: string;
  controlsId: string;
  expanded: boolean;
  itemCount: number;
  onToggle: () => void;
}) {
  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{
        alignItems: "center",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1.5,
        justifyContent: "space-between",
        mb: 1,
        pl: 1.5,
      }}
    >
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {`明細 ${itemCount}件（すべて${categoryName}）`}
      </Typography>
      <Button
        aria-controls={controlsId}
        aria-expanded={expanded}
        endIcon={<ExpandMoreIcon />}
        onClick={onToggle}
        size="small"
        sx={{
          flexShrink: 0,
          ...(expanded && { "& .MuiButton-endIcon": { transform: "rotate(180deg)" } }),
        }}
        type="button"
        variant="text"
      >
        {expanded ? "明細を閉じる" : "明細を開く"}
      </Button>
    </Stack>
  );
}

/** 商品一覧の件数と明細操作を表示する。 */
export function ReviewItemsSectionHeader({
  busy,
  isCategorySplit,
  itemCount,
  onAddItem,
  onCategorySplitChange,
  productCount,
}: {
  busy: boolean;
  isCategorySplit: boolean;
  itemCount: number;
  onAddItem: () => void;
  onCategorySplitChange: (split: boolean) => void;
  productCount: number;
}) {
  return (
    <Stack
      direction="row"
      sx={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", mb: 1 }}
    >
      <Typography component="h3" variant="subtitle1" sx={{ fontWeight: 700 }}>
        商品一覧（{itemCount}件）
      </Typography>
      <Stack direction="row" spacing={1}>
        {productCount > 1 && (
          <Button
            disabled={busy}
            type="button"
            onClick={() => onCategorySplitChange(!isCategorySplit)}
          >
            {isCategorySplit ? "単一カテゴリに戻す" : "カテゴリを分ける"}
          </Button>
        )}
        <Button disabled={busy} type="button" onClick={onAddItem}>
          明細を追加
        </Button>
      </Stack>
    </Stack>
  );
}

/** 商品一覧全体への修正・確認案内を表示する。 */
export function ReviewItemsGuidanceAlerts({ guidance }: { guidance: ReviewGuidanceItem[] }) {
  return (
    <>
      {guidance
        .filter((issue) => issue.target === "items" && issue.scope !== "receipt")
        .map((issue) => (
          <Alert key={issue.id} severity={issue.required ? "error" : "info"} sx={{ mb: 1.5 }}>
            <Typography variant="subtitle2">{issue.required ? "修正必須" : "確認推奨"}</Typography>
            {issue.message}
          </Alert>
        ))}
    </>
  );
}

/** 合計のみ登録時の明細扱いを説明する。 */
export function ReviewItemsTotalOnlyNotice() {
  return (
    <Alert severity="info" sx={{ mb: 1 }}>
      税を推測せず、レシート合計だけで保存します。商品明細は確認用に残りますが、履歴・予算・カテゴリ集計には使われません。
    </Alert>
  );
}

/** 明細が無い状態を表示する。 */
export function ReviewItemsEmptyState() {
  return (
    <Typography variant="body2">
      明細はありません。レシートの合計とカテゴリを確認してください。
    </Typography>
  );
}

/** 商品一覧の列見出しを表示する。 */
export function ReviewItemsColumnHeader() {
  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{ display: { xs: "none", sm: "flex" }, px: 1.5, mb: 0.5, color: "text.secondary" }}
    >
      <Typography variant="caption" sx={{ width: "1.5em", flexShrink: 0 }}>
        No.
      </Typography>
      <Typography variant="caption" sx={{ flex: 1, minWidth: 0 }}>
        商品名・内容
      </Typography>
      <Typography
        variant="caption"
        sx={{ whiteSpace: "nowrap", flexShrink: 0, textAlign: "right" }}
      >
        金額
      </Typography>
      <Typography variant="caption" sx={{ width: 88, flexShrink: 0, textAlign: "right" }}>
        税率
      </Typography>
      <Typography variant="caption" sx={{ width: 88, flexShrink: 0, textAlign: "center" }}>
        詳細
      </Typography>
    </Stack>
  );
}

/** 商品明細ごとの行と編集カードを表示する。 */
export function ReviewItemsRows(
  props: Omit<
    ReviewDialogItemsSectionProps,
    "collapseGuidance" | "amountMatched" | "collapseResetKey"
  >,
) {
  const {
    items,
    products,
    guidance,
    expanded,
    taxDetails,
    busy,
    categories,
    categoryNames,
    isCategorySplit,
    draft,
    taxModelActive = true,
    taxUpdatingItemId,
    register,
    onToggleItem,
    onOpenItem,
    onToggleTaxDetail,
    onRemoveItem,
    onItemChange,
    onAssignCategoryToItems,
    onDiscountTargetChange,
    onTaxRateChange,
    onConfirmItemTax,
    onAmountBasisChange,
  } = props;
  return (
    <Stack spacing={1}>
      {items.map((item, index) => {
        const itemIssues = guidance.filter((issue) => issue.target === item.id);
        const target = products.find((product) => product.id === item.discountTargetItemId);
        return (
          <ReviewItemRow
            key={item.id}
            item={item}
            index={index}
            issues={itemIssues}
            open={expanded[item.id] ?? false}
            registerRef={register(item.id)}
            onToggle={() => onToggleItem(item.id)}
            onOpen={() => onOpenItem(item.id)}
            busy={busy}
            categoryName={categoryNames.get(item.categoryId)}
            targetName={target?.itemName}
            taxModelActive={taxModelActive}
          >
            <Stack spacing={1}>
              {itemIssues.map((issue) => (
                <Alert key={issue.id} severity={issue.required ? "error" : "info"}>
                  {issue.message}
                </Alert>
              ))}
              <ReviewItemCard
                embedded
                item={item}
                index={index}
                categories={categories}
                categoryNamesById={categoryNames}
                productItems={products}
                selectedReviewDraft={draft}
                isCategorySplit={isCategorySplit}
                isExpanded={taxDetails[item.id] ?? false}
                taxUpdatingItemId={taxUpdatingItemId}
                disabled={busy}
                enableItemTaxEditing
                inlineTaxEditing
                taxModelActive={taxModelActive}
                onAmountBasisChange={onAmountBasisChange}
                onItemChange={onItemChange}
                onRemoveItem={onRemoveItem}
                onAssignCategoryToItems={onAssignCategoryToItems}
                onDiscountTargetChange={onDiscountTargetChange}
                onTaxRateChange={onTaxRateChange}
                onConfirmItemTax={onConfirmItemTax}
                onToggleDetail={() => onToggleTaxDetail(item.id)}
              />
            </Stack>
          </ReviewItemRow>
        );
      })}
    </Stack>
  );
}
