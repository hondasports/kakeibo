import { Alert, Box, Button, Skeleton, Stack, Typography } from "@mui/material";

/** 下書き読み込み中の骨架を表示する。 */
export function ReviewDialogLoadingState() {
  return (
    <Stack aria-label="下書きを読み込んでいます" role="status" spacing={2}>
      <Skeleton height={20} width="70%" />
      <Skeleton height={44} variant="rounded" />
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
        <Skeleton height={44} variant="rounded" />
        <Skeleton height={44} variant="rounded" />
        <Skeleton height={44} variant="rounded" />
      </Stack>
      <Skeleton height={44} variant="rounded" />
      <Stack spacing={1}>
        <Skeleton height={64} variant="rounded" />
        <Skeleton height={64} variant="rounded" />
        <Skeleton height={64} variant="rounded" />
      </Stack>
    </Stack>
  );
}

/** 下書き不明エラーと閉じる操作を表示する。 */
export function ReviewDialogNotFound({ onClose }: { onClose: () => void }) {
  return (
    <Alert
      severity="error"
      action={
        <Button color="inherit" onClick={onClose} size="small" type="button">
          閉じる
        </Button>
      }
    >
      下書きが見つかりません。閉じて一覧を更新し、もう一度確認してください。
    </Alert>
  );
}

/** デスクトップ幅のレシート画像を表示する。 */
export function ReviewReceiptImageAside({ imageDataUrl }: { imageDataUrl: string }) {
  return (
    <Box
      component="aside"
      aria-label="レシート画像"
      sx={{
        display: { xs: "none", md: "block" },
        position: { md: "sticky" },
        top: 0,
        minWidth: 0,
      }}
    >
      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        読み取り元のレシート
      </Typography>
      <Box
        component="img"
        src={imageDataUrl}
        alt="読み取り元のレシート"
        sx={{
          width: "100%",
          maxHeight: "70dvh",
          objectFit: "contain",
          objectPosition: "top",
        }}
      />
    </Box>
  );
}

/** モバイル幅の折りたたみレシート画像を表示する。 */
export function ReviewReceiptImageCollapsible({ imageDataUrl }: { imageDataUrl: string }) {
  return (
    <Box component="details" sx={{ display: { xs: "block", md: "none" }, minWidth: 0 }}>
      <Typography
        component="summary"
        variant="body2"
        sx={{ color: "text.secondary", cursor: "pointer" }}
      >
        レシート画像を表示
      </Typography>
      <Box
        component="img"
        src={imageDataUrl}
        alt="読み取り元のレシート"
        sx={{
          width: "100%",
          maxHeight: "50dvh",
          objectFit: "contain",
          objectPosition: "top",
          mt: 1,
        }}
      />
    </Box>
  );
}

/** 保存状態と次操作の説明文を導出する。 */
export function resolveReviewDialogSaveStateText({
  busy,
  reviewError,
  requiredCount,
  submitLabel,
}: {
  busy: boolean;
  reviewError: string;
  requiredCount: number;
  submitLabel: string;
}) {
  return busy
    ? "変更を保存しています…"
    : reviewError
      ? "変更を保存できませんでした。内容を確認して再試行してください。"
      : requiredCount > 0
        ? "修正が必要な項目を直すと下書きに保存できます。登録は一覧の「登録する」から行います。"
        : `入力した内容は「${submitLabel}」で下書きに保存されます。登録は一覧の「登録する」から行います。`;
}

/** 保存状態と次操作の説明を表示する。 */
export function ReviewDialogSaveStateText(props: {
  busy: boolean;
  reviewError: string;
  requiredCount: number;
  submitLabel: string;
}) {
  return (
    <Typography
      variant="body2"
      sx={{ color: "text.secondary" }}
      aria-label="保存状態"
      aria-live="polite"
    >
      {resolveReviewDialogSaveStateText(props)}
    </Typography>
  );
}
