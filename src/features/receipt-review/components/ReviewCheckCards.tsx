import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorIcon from "@mui/icons-material/Error";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { Box, Chip, Stack, Typography } from "@mui/material";
import { formatYen } from "../../../../lib/domain/common/currency";
import { getTaxModeLabel } from "../../../../lib/domain/aiExpenseDrafts/receiptItemTaxViewModel";
import type { ReviewAmountCheck } from "../../../../lib/domain/aiExpenseDrafts/reviewAmountChecks";
import type { ReviewCheckStatus } from "../../../../lib/domain/aiExpenseDrafts/reviewCheckUtils";
import type { ReviewTaxRateCheck } from "../../../../lib/domain/aiExpenseDrafts/reviewTaxChecks";

const STATUS_LABEL: Record<ReviewCheckStatus, string> = {
  matched: "一致",
  mismatch: "不一致",
  uncomparable: "比較不能",
};

function StatusChip({ status }: { status: ReviewCheckStatus }) {
  return (
    <Chip
      size="small"
      variant="outlined"
      color={status === "matched" ? "success" : status === "mismatch" ? "error" : "warning"}
      icon={
        status === "matched" ? (
          <CheckCircleIcon />
        ) : status === "mismatch" ? (
          <ErrorIcon />
        ) : (
          <WarningAmberIcon />
        )
      }
      label={STATUS_LABEL[status]}
    />
  );
}

function yen(value: number | undefined): string {
  return value === undefined ? "未確定" : formatYen(value);
}

export function CheckCard({
  title,
  status,
  children,
}: {
  title: string;
  status: ReviewCheckStatus;
  children: React.ReactNode;
}) {
  return (
    <Box
      sx={{
        border: "1px solid",
        borderColor:
          status === "matched" ? "success.main" : status === "mismatch" ? "error.main" : "divider",
        borderRadius: 1,
        p: 1.5,
        minWidth: 0,
      }}
    >
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 1 }}>
        <Typography component="h4" variant="subtitle2" sx={{ fontWeight: 700 }}>
          {title}
        </Typography>
        <StatusChip status={status} />
      </Stack>
      {children}
    </Box>
  );
}

const numericSx = {
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
  textAlign: "right",
} as const;

export function AmountCheckLine({ label, value }: { label: string; value: number | undefined }) {
  return (
    <Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={numericSx}>
        {yen(value)}
      </Typography>
    </Stack>
  );
}

export function AmountCheckBody({ check }: { check: ReviewAmountCheck }) {
  if (check.status === "matched") {
    return null;
  }
  if (check.status === "uncomparable") {
    return (
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {check.reason ?? "比較に必要な情報が不足しています"}
      </Typography>
    );
  }

  if (check.variant === "external") {
    return (
      <Stack spacing={0.5}>
        {check.mismatchStep === "itemsVsSubtotal" ? (
          <>
            <AmountCheckLine label="明細合計" value={check.itemsPrintedTotalYen} />
            <AmountCheckLine label="印字小計（税抜）" value={check.printedSubtotalYen} />
          </>
        ) : (
          <>
            <AmountCheckLine label="小計＋税額" value={check.expectedPaidYen} />
            <AmountCheckLine label="支払額" value={check.paidTotalYen} />
          </>
        )}
        <Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}>
          <Typography variant="body2" color="error.main" sx={{ fontWeight: 700 }}>
            差額
          </Typography>
          <Typography variant="body2" color="error.main" sx={{ ...numericSx, fontWeight: 700 }}>
            {yen(check.differenceYen === undefined ? undefined : Math.abs(check.differenceYen))}
          </Typography>
        </Stack>
      </Stack>
    );
  }

  return (
    <Stack spacing={0.5}>
      <AmountCheckLine label="明細合計" value={check.itemsComparableTotalYen} />
      <AmountCheckLine label="支払額" value={check.paidTotalYen} />
      <Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}>
        <Typography variant="body2" color="error.main" sx={{ fontWeight: 700 }}>
          差額
        </Typography>
        <Typography variant="body2" color="error.main" sx={{ ...numericSx, fontWeight: 700 }}>
          {yen(check.differenceYen === undefined ? undefined : Math.abs(check.differenceYen))}
        </Typography>
      </Stack>
    </Stack>
  );
}

function TaxRateCheckBody({ check }: { check: ReviewTaxRateCheck }) {
  if (check.rows.length === 0) {
    return (
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {check.reason ?? "税率別の対象額が読み取れていません"}
      </Typography>
    );
  }
  return (
    <Stack spacing={0.5}>
      {check.rows.map((row, index) => (
        <Box key={`${row.taxRatePercent}-${index}`}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            sx={{
              justifyContent: "space-between",
              gap: 1,
              alignItems: { xs: "stretch", sm: "baseline" },
            }}
          >
            <Typography variant="body2" sx={{ whiteSpace: "nowrap" }}>
              {row.taxRatePercent}%
              {row.taxMode ? ` ${getTaxModeLabel(row.taxMode)}` : "（印字なし）"}
            </Typography>
            <Typography
              variant="body2"
              sx={{
                fontVariantNumeric: "tabular-nums",
                overflowWrap: "anywhere",
                textAlign: "right",
                color: row.status === "mismatch" ? "error.main" : undefined,
              }}
            >
              現在 {yen(row.currentYen)} ／ {row.sourceLabel ?? "対象額"} {yen(row.printedYen)}
            </Typography>
          </Stack>
          {row.status === "mismatch" && row.differenceYen !== undefined && (
            <Typography
              variant="caption"
              color="error.main"
              sx={{ display: "block", textAlign: "right", fontVariantNumeric: "tabular-nums" }}
            >
              差額 {formatYen(Math.abs(row.differenceYen))}
            </Typography>
          )}
          {row.status === "uncomparable" && row.reason && (
            <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
              {row.reason}
            </Typography>
          )}
        </Box>
      ))}
    </Stack>
  );
}

/** 金額確認カードの見出し文。履歴の編集ダイアログも同じ文言を使う。 */
export function getAmountCheckHeadline(amount: ReviewAmountCheck): string {
  if (amount.status === "matched") return "商品の金額と支払額が一致しています";
  if (amount.status === "uncomparable") return "金額を比較できません";
  return amount.differenceYen === undefined
    ? "金額が一致していません"
    : `金額が${formatYen(Math.abs(amount.differenceYen))}合いません`;
}

export function ReviewCheckCards({
  amount,
  taxRate,
  evidence,
}: {
  amount: ReviewAmountCheck;
  taxRate: ReviewTaxRateCheck;
  evidence?: string[];
}) {
  const showTaxRate = taxRate.status !== "matched";
  // すべて一致したら、一致の表示は上部の確認状態に任せて検算カードは出さない。
  if (amount.status === "matched" && !showTaxRate) return null;
  const labels = [
    evidence?.includes("explicit_label:excluded") ? "税抜" : null,
    evidence?.includes("explicit_label:included") ? "税込" : null,
  ].filter(Boolean);
  return (
    <Box
      component="section"
      aria-label="確認結果"
      sx={{
        display: "grid",
        gridTemplateColumns: showTaxRate
          ? { xs: "minmax(0,1fr)", sm: "minmax(0,1fr) minmax(0,1fr)" }
          : "minmax(0,1fr)",
        gap: 1.5,
      }}
    >
      <CheckCard title="金額確認" status={amount.status}>
        <Typography variant="body2" aria-live={amount.status === "matched" ? "polite" : undefined}>
          {getAmountCheckHeadline(amount)}
        </Typography>
        <AmountCheckBody check={amount} />
        {amount.status === "mismatch" && (
          <Typography variant="body2">商品の金額・税込／税抜・税率を確認してください</Typography>
        )}
        {labels.length > 0 && (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            レシートに{labels.map((label) => `「${label}」`).join("・")}の表記があります
          </Typography>
        )}
      </CheckCard>
      {showTaxRate && (
        <CheckCard title="税率別集計" status={taxRate.status}>
          <TaxRateCheckBody check={taxRate} />
        </CheckCard>
      )}
    </Box>
  );
}
