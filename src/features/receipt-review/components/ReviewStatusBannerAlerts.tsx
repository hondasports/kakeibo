import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { formatYen } from "../../../../lib/domain/common/currency";
import type { ReviewGuidanceItem } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";
import type { ReviewAmountCheck } from "../../../../lib/domain/aiExpenseDrafts/reviewAmountChecks";
import type { ReviewTaxRateCheck } from "../../../../lib/domain/aiExpenseDrafts/reviewTaxChecks";
import { REVIEW_BLOCKER_REASONS } from "../../../../lib/domain/aiExpenseDrafts/reviewCheckUtils";
import { AmountCheckLine } from "./ReviewCheckCards";

type BusyJumpProps = {
  busy: boolean;
  onJump: (target: string) => void;
};

/** 金額一致が確認済みの成功表示を返す。 */
export function ConfirmedAmountBanner({
  amount,
  itemCount,
}: {
  amount: ReviewAmountCheck;
  itemCount: number;
}) {
  // 表示する合計が商品の表示金額の合計と違えば、税込に直した合計だと分かるよう「税込・」を付ける。
  const shownTotalYen = amount.itemsComparableTotalYen ?? amount.expectedPaidYen;
  const taxIncluded =
    amount.variant === "external" ||
    (amount.itemsPrintedTotalYen !== undefined && shownTotalYen !== amount.itemsPrintedTotalYen);
  return (
    <Stack spacing={1.5} component="section" aria-label="全体の確認状態">
      <Alert severity="success">
        <Typography variant="subtitle2">金額は一致しています</Typography>
        <Stack spacing={0.5}>
          <AmountCheckLine
            label={`商品の合計（${taxIncluded ? "税込・" : ""}${itemCount}件）`}
            value={shownTotalYen}
          />
          <AmountCheckLine label="支払額" value={amount.paidTotalYen} />
        </Stack>
      </Alert>
    </Stack>
  );
}

/** 金額不一致の修正導線を表示する。 */
export function AmountMismatchAlert({
  amount,
  busy,
  onJump,
}: BusyJumpProps & { amount: ReviewAmountCheck }) {
  return (
    <Alert severity="error">
      <Typography variant="subtitle2">印字額と明細の金額が一致していません</Typography>
      <Typography variant="body2">
        {amount.differenceYen === undefined
          ? "商品一覧の金額確認と、商品の税込／税抜・税率を確認してください。"
          : `${amount.mismatchStep === "itemsVsSubtotal" ? "商品の合計とレシートの小計" : amount.mismatchStep === "subtotalTaxVsPaid" ? "レシートの小計と税額の合計と支払額" : "商品の合計と支払額"}が${formatYen(Math.abs(amount.differenceYen))}合いません。商品の税込／税抜・税率を確認してください。`}
      </Typography>
      <Box>
        <Button
          disabled={busy}
          size="small"
          type="button"
          onClick={() => onJump(amount.focusTarget ?? "items")}
        >
          金額を確認する
        </Button>
      </Box>
    </Alert>
  );
}

/** 金額と税率に共通する税設定 blocker の案内を表示する。 */
export function CombinedTaxWarningAlert({
  amount,
  taxRate,
  sharedBlockerCode,
  combinedItemCount,
  busy,
  onJump,
}: BusyJumpProps & {
  amount: ReviewAmountCheck;
  taxRate: ReviewTaxRateCheck;
  sharedBlockerCode?: string;
  combinedItemCount: number;
}) {
  return (
    <Alert severity="warning">
      <Typography variant="subtitle2">
        {sharedBlockerCode === "unverified-tax-summary"
          ? "商品の金額を確認してください"
          : sharedBlockerCode === "basis-conflict"
            ? REVIEW_BLOCKER_REASONS.basisConflict
            : "税設定の確認が必要な商品があります"}
      </Typography>
      <Typography variant="body2">
        {sharedBlockerCode === "unverified-tax-summary"
          ? "商品の金額・税込／税抜・税率をレシートと照合してください。"
          : sharedBlockerCode === "basis-conflict"
            ? `税込／税抜の設定が一致していない商品が${combinedItemCount}件あります。商品ごとに確認してください。`
            : `税設定の確認が必要な商品が${combinedItemCount}件あります。商品ごとに確認してください。`}
      </Typography>
      <Box>
        <Button
          disabled={busy}
          size="small"
          type="button"
          onClick={() => onJump(taxRate.focusTarget ?? amount.focusTarget ?? "items")}
        >
          {sharedBlockerCode === "unverified-tax-summary"
            ? "商品とレシートを確認する"
            : sharedBlockerCode === "basis-conflict"
              ? "該当商品を確認する"
              : "税設定を確認する"}
        </Button>
      </Box>
    </Alert>
  );
}

/** 金額だけが比較不能なときの案内を表示する。 */
export function AmountUncomparableAlert({
  amount,
  busy,
  onJump,
}: BusyJumpProps & { amount: ReviewAmountCheck }) {
  return (
    <Alert severity="warning">
      <Typography variant="subtitle2">金額を比較できません</Typography>
      <Typography variant="body2">
        {amount.reason ?? "比較に必要な情報が不足しています"}。レシートと照合してください。
      </Typography>
      <Box>
        <Button
          disabled={busy}
          size="small"
          type="button"
          onClick={() => onJump(amount.focusTarget ?? "items")}
        >
          金額を確認する
        </Button>
      </Box>
    </Alert>
  );
}

/** 税率不一致の修正導線を表示する。 */
export function TaxRateMismatchAlert({
  taxRate,
  busy,
  onJump,
}: BusyJumpProps & { taxRate: ReviewTaxRateCheck }) {
  return (
    <Alert severity="error">
      <Typography variant="subtitle2">商品の税率を確認してください</Typography>
      <Typography variant="body2">
        レシートの税内訳と、商品の税率設定が一致していません。
      </Typography>
      <Box>
        <Button
          disabled={busy}
          size="small"
          type="button"
          onClick={() => onJump(taxRate.focusTarget ?? "items")}
        >
          税率を確認する
        </Button>
      </Box>
    </Alert>
  );
}

/** 税率だけが比較不能なときの案内を表示する。 */
export function TaxRateUncomparableAlert({
  taxRate,
  busy,
  onJump,
}: BusyJumpProps & { taxRate: ReviewTaxRateCheck }) {
  return (
    <Alert severity="warning">
      <Typography variant="subtitle2">
        {taxRate.blockerCode === "unverified-tax-summary"
          ? "商品の金額を確認してください"
          : "商品の税率を確認してください"}
      </Typography>
      <Typography variant="body2">
        {taxRate.reason ?? "商品の税率または税込／税抜設定を、レシートと照合してください。"}
      </Typography>
      <Box>
        <Button
          disabled={busy}
          size="small"
          type="button"
          onClick={() => onJump(taxRate.focusTarget ?? "items")}
        >
          {taxRate.blockerCode === "unverified-tax-summary"
            ? "商品とレシートを確認する"
            : "税率を確認する"}
        </Button>
      </Box>
    </Alert>
  );
}

/** 確認・修正項目の一覧と箇所への導線を表示する。 */
export function ReviewIssueList({
  issues,
  busy,
  onJump,
}: BusyJumpProps & { issues: ReviewGuidanceItem[] }) {
  return (
    <Stack component="ul" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
      {issues.map((issue) => (
        <Box component="li" key={issue.id}>
          <Typography
            component="span"
            variant="body2"
            color={issue.required ? "error.main" : "text.secondary"}
          >
            {issue.message}
          </Typography>{" "}
          <Button disabled={busy} type="button" size="small" onClick={() => onJump(issue.target)}>
            {issue.required ? "修正箇所へ" : "確認箇所へ"}
          </Button>
        </Box>
      ))}
    </Stack>
  );
}

/** レシート全体の読み取り確認を表示する。 */
export function ReceiptIssueAlerts({
  issues,
  busy,
  onJump,
}: BusyJumpProps & { issues: ReviewGuidanceItem[] }) {
  return (
    <>
      {issues.map((issue) => (
        <Alert key={issue.id} severity="info">
          <Typography variant="subtitle2">レシート全体の確認</Typography>
          {issue.message}
          <Box>
            <Button disabled={busy} size="small" type="button" onClick={() => onJump(issue.target)}>
              商品一覧を見比べる
            </Button>
          </Box>
        </Alert>
      ))}
    </>
  );
}
