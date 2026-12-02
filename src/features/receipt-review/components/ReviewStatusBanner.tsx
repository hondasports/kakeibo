import { Alert, Box, Stack } from "@mui/material";
import type { ReviewGuidanceItem } from "../../../../lib/domain/aiExpenseDrafts/reviewGuidance";
import type { ReviewChecks } from "../../../../lib/domain/aiExpenseDrafts/reviewChecks";
import {
  AmountMismatchAlert,
  AmountUncomparableAlert,
  CombinedTaxWarningAlert,
  ConfirmedAmountBanner,
  ReceiptIssueAlerts,
  ReviewIssueList,
  TaxRateMismatchAlert,
  TaxRateUncomparableAlert,
} from "./ReviewStatusBannerAlerts";

/** 金額・税率チェックから表示する警告の組み合わせを決める。 */
function resolveReviewStatusAlertFlags({
  amount,
  taxRate,
  amountTaxResolved,
  unresolvedTaxItemCount,
}: {
  amount: ReviewChecks["amount"];
  taxRate: ReviewChecks["taxRate"];
  amountTaxResolved: boolean;
  unresolvedTaxItemCount: number;
}) {
  const checksAreMatched =
    amountTaxResolved && amount.status === "matched" && taxRate.status === "matched";
  const sharedBlockerCode =
    amount.status === "uncomparable" &&
    taxRate.status === "uncomparable" &&
    amount.blockerCode === taxRate.blockerCode
      ? amount.blockerCode
      : undefined;
  const combineUncomparable =
    sharedBlockerCode === "unresolved-tax" ||
    sharedBlockerCode === "basis-conflict" ||
    sharedBlockerCode === "unverified-tax-summary";
  const combinedAffectedItemCount = new Set([
    ...(amount.affectedItemIds ?? []),
    ...(taxRate.affectedItemIds ?? []),
  ]).size;
  return {
    checksAreMatched,
    sharedBlockerCode,
    combineUncomparable,
    combinedItemCount: combinedAffectedItemCount || unresolvedTaxItemCount,
  };
}

type ReviewStatusCheckFlags = ReturnType<typeof resolveReviewStatusAlertFlags>;
type ReviewStatusActionProps = {
  busy: boolean;
  onJump: (target: string) => void;
};

/** 金額・税率チェックの警告alertを表示する。 */
function AmountTaxCheckAlerts({
  amount,
  busy,
  combinedItemCount,
  combineUncomparable,
  onJump,
  sharedBlockerCode,
  taxModelActive,
  taxRate,
}: ReviewStatusCheckFlags &
  ReviewStatusActionProps & {
    amount: ReviewChecks["amount"];
    taxModelActive: boolean;
    taxRate: ReviewChecks["taxRate"];
  }) {
  return (
    <>
      {amount.status === "mismatch" && (
        <AmountMismatchAlert amount={amount} busy={busy} onJump={onJump} />
      )}
      {combineUncomparable && (
        <CombinedTaxWarningAlert
          amount={amount}
          taxRate={taxRate}
          sharedBlockerCode={sharedBlockerCode}
          combinedItemCount={combinedItemCount}
          busy={busy}
          onJump={onJump}
        />
      )}
      {amount.status === "uncomparable" && !combineUncomparable && (
        <AmountUncomparableAlert amount={amount} busy={busy} onJump={onJump} />
      )}
      {taxRate.status === "mismatch" && (
        <TaxRateMismatchAlert taxRate={taxRate} busy={busy} onJump={onJump} />
      )}
      {taxModelActive && taxRate.status === "uncomparable" && !combineUncomparable && (
        <TaxRateUncomparableAlert taxRate={taxRate} busy={busy} onJump={onJump} />
      )}
    </>
  );
}

/** 金額一致時の成功表示またはscreen reader向け通知を表示する。 */
function MatchedAmountNotice({
  checksAreMatched,
  issueCount,
}: {
  checksAreMatched: boolean;
  issueCount: number;
}) {
  if (!checksAreMatched) return null;
  if (issueCount === 0) {
    return <Alert severity="success">金額は一致しています。</Alert>;
  }
  return (
    <Box
      aria-live="polite"
      sx={{
        position: "absolute",
        width: "1px",
        height: "1px",
        padding: 0,
        margin: "-1px",
        overflow: "hidden",
        clip: "rect(0, 0, 0, 0)",
        whiteSpace: "nowrap",
        border: 0,
      }}
    >
      金額は一致しています。
    </Box>
  );
}

/** 確認箇所とレシート全体の読取確認を表示する。 */
function ReviewStatusIssueAlerts({
  busy,
  checksAreMatched,
  issues,
  onJump,
  receiptIssues,
}: ReviewStatusActionProps & {
  checksAreMatched: boolean;
  issues: ReviewGuidanceItem[];
  receiptIssues: ReviewGuidanceItem[];
}) {
  return (
    <>
      {issues.length > 0 && <ReviewIssueList issues={issues} busy={busy} onJump={onJump} />}
      {!checksAreMatched && (
        <ReceiptIssueAlerts issues={receiptIssues} busy={busy} onJump={onJump} />
      )}
    </>
  );
}

/** レビュー全体の金額・税率・確認項目に対応する案内を組み立てる。 */
export function ReviewStatusBanner({
  checks,
  amountTaxResolved = true,
  amountConfirmed = false,
  itemCount = 0,
  issues,
  unresolvedTaxItemCount,
  taxModelActive = true,
  receiptIssues = [],
  busy,
  onJump,
}: {
  checks: ReviewChecks;
  amountTaxResolved?: boolean;
  /** 金額が一致し登録額も決まっている。一致の表示だけを出す（Issue #1563） */
  amountConfirmed?: boolean;
  /** 商品一覧の件数（一致時の「商品の合計（N件）」に使う） */
  itemCount?: number;
  /** 明細・基本情報など特定箇所への確認・修正項目 */
  issues: ReviewGuidanceItem[];
  /** 税率または税込／税抜が未確定の明細数 */
  unresolvedTaxItemCount: number;
  /** 税モデルのない下書きは税確認を求めないので、税率別の比較不能を案内しない */
  taxModelActive?: boolean;
  /** レシート全体の読み取り確認 */
  receiptIssues?: ReviewGuidanceItem[];
  busy: boolean;
  onJump: (target: string) => void;
}) {
  const { amount, taxRate } = checks;
  if (amountConfirmed) {
    return <ConfirmedAmountBanner amount={amount} itemCount={itemCount} />;
  }
  const flags = resolveReviewStatusAlertFlags({
    amount,
    taxRate,
    amountTaxResolved,
    unresolvedTaxItemCount,
  });

  return (
    <Stack spacing={1.5} component="section" aria-label="全体の確認状態">
      <AmountTaxCheckAlerts
        {...flags}
        amount={amount}
        busy={busy}
        onJump={onJump}
        taxModelActive={taxModelActive}
        taxRate={taxRate}
      />
      <MatchedAmountNotice checksAreMatched={flags.checksAreMatched} issueCount={issues.length} />
      <ReviewStatusIssueAlerts
        busy={busy}
        checksAreMatched={flags.checksAreMatched}
        issues={issues}
        onJump={onJump}
        receiptIssues={receiptIssues}
      />
    </Stack>
  );
}
