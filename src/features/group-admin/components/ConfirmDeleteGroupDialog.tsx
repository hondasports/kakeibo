import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type { GroupDeletionPreviewCount as DomainGroupDeletionPreviewCount } from "../../../../lib/domain/groupDeletion/groupDeletionWorkflow";
import { RECURRING_ENTRY_LABEL } from "../../../../lib/domain/recurringRules/recurringCopy";

export type GroupDeletionPreviewCount = DomainGroupDeletionPreviewCount;

type GroupDeletionPreview = {
  groupName: string;
  members: GroupDeletionPreviewCount;
  invitations: GroupDeletionPreviewCount;
  sourceDocuments: GroupDeletionPreviewCount;
  expenseEntries: GroupDeletionPreviewCount;
  receipts: GroupDeletionPreviewCount;
  receiptImages: GroupDeletionPreviewCount;
  categories: GroupDeletionPreviewCount;
  aiDrafts: GroupDeletionPreviewCount;
  aiDraftItems: GroupDeletionPreviewCount;
  analysisBatches: GroupDeletionPreviewCount;
  analysisJobs: GroupDeletionPreviewCount;
  weekSessions: GroupDeletionPreviewCount;
  managementAuditLogs: GroupDeletionPreviewCount;
  recurringRules: GroupDeletionPreviewCount;
};

type ConfirmDeleteGroupDialogProps = {
  open: boolean;
  preview: GroupDeletionPreview | null | undefined;
  confirmationName: string;
  confirming: boolean;
  previewError?: boolean;
  onConfirmationNameChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
};

function formatImpactLine(label: string, impact: GroupDeletionPreviewCount) {
  if (impact.accuracy === "unknown") return `${label}: 件数は削除処理中に確定します`;
  return `${label}: ${impact.count}件${impact.accuracy === "at_least" ? "以上" : ""}`;
}

/** 削除対象ごとの件数行を表示順に組み立てる。 */
function buildDeletionImpactRows(preview: GroupDeletionPreview) {
  return [
    formatImpactLine("所属メンバー", preview.members),
    formatImpactLine("支出/収入データ", preview.expenseEntries),
    formatImpactLine("レシート", preview.receipts),
    formatImpactLine("招待", preview.invitations),
    `${formatImpactLine("取り込み元ドキュメント", preview.sourceDocuments)} / ${formatImpactLine("添付画像", preview.receiptImages)}`,
    formatImpactLine("カテゴリ", preview.categories),
    `${formatImpactLine("AI解析下書き", preview.aiDrafts)} / ${formatImpactLine("下書き明細", preview.aiDraftItems)}`,
    `${formatImpactLine("AI解析バッチ", preview.analysisBatches)} / ${formatImpactLine("AI解析ジョブ", preview.analysisJobs)}`,
    formatImpactLine("週次セッション", preview.weekSessions),
    // 既存表示と同じく監査ログと定期定義は区切りなしで連結する。
    formatImpactLine("管理操作の監査ログ", preview.managementAuditLogs) +
      formatImpactLine(RECURRING_ENTRY_LABEL, preview.recurringRules),
  ];
}

/** 削除対象名と影響件数の一覧を表示する。 */
function GroupDeletionImpactPreview({ preview }: { preview: GroupDeletionPreview }) {
  return (
    <Stack spacing={0.5}>
      <Typography data-testid="delete-group-target-name" variant="subtitle2">
        削除対象: {preview.groupName}
      </Typography>
      {buildDeletionImpactRows(preview).map((line, index) => (
        <Typography sx={{ color: "text.secondary" }} key={index} variant="body2">
          {line}
        </Typography>
      ))}
    </Stack>
  );
}

/** previewの状態に応じた影響範囲表示を返す。 */
function GroupDeletionImpactState({
  preview,
  previewError,
}: {
  preview: GroupDeletionPreview | null | undefined;
  previewError: boolean;
}) {
  if (previewError) {
    return (
      <Alert severity="error" variant="outlined">
        削除対象の影響範囲を読み込めませんでした。戻ってからもう一度お試しください。
      </Alert>
    );
  }
  if (preview) {
    return <GroupDeletionImpactPreview preview={preview} />;
  }
  return (
    <Typography sx={{ color: "text.secondary" }} variant="body2">
      削除対象の影響範囲を読み込んでいます。
    </Typography>
  );
}

/** 削除確認用のグループ名入力欄を表示する。 */
function GroupDeletionConfirmationField({
  confirmationName,
  confirming,
  groupName,
  onConfirmationNameChange,
  preview,
  previewError,
}: {
  confirmationName: string;
  confirming: boolean;
  groupName: string;
  onConfirmationNameChange: (value: string) => void;
  preview: GroupDeletionPreview | null | undefined;
  previewError: boolean;
}) {
  return (
    <>
      <Typography variant="body2">
        削除を実行するには、グループ名「{groupName}」を入力してください。
      </Typography>

      <TextField
        autoComplete="off"
        autoFocus
        disabled={confirming || !preview || previewError}
        fullWidth
        label="確認用グループ名"
        onChange={(event) => onConfirmationNameChange(event.target.value)}
        value={confirmationName}
      />
    </>
  );
}

/** 削除dialogの戻る/実行buttonを表示する。 */
function GroupDeletionDialogActions({
  confirming,
  isNameMatched,
  onCancel,
  onConfirm,
  preview,
  previewError,
}: {
  confirming: boolean;
  isNameMatched: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  preview: GroupDeletionPreview | null | undefined;
  previewError: boolean;
}) {
  return (
    <DialogActions>
      <Button disabled={confirming} onClick={onCancel}>
        戻る
      </Button>
      <Button
        color="error"
        disabled={confirming || !preview || previewError || !isNameMatched}
        onClick={onConfirm}
        startIcon={confirming ? <CircularProgress color="inherit" size={16} /> : undefined}
        variant="contained"
      >
        削除を開始する
      </Button>
    </DialogActions>
  );
}

export function ConfirmDeleteGroupDialog({
  open,
  preview,
  confirmationName,
  confirming,
  previewError = false,
  onConfirmationNameChange,
  onCancel,
  onConfirm,
}: ConfirmDeleteGroupDialogProps) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const groupName = preview?.groupName ?? "";
  const isNameMatched = confirmationName.trim() === groupName.trim() && groupName.trim().length > 0;

  return (
    <Dialog
      fullScreen={fullScreen}
      fullWidth
      maxWidth="sm"
      onClose={confirming ? undefined : onCancel}
      open={open}
    >
      <DialogTitle>グループを削除しますか？</DialogTitle>
      <DialogContent>
        <Stack aria-live="polite" spacing={2}>
          <Alert severity="error" variant="outlined">
            実行後すぐに利用できなくなります。家計データの完全削除はバックグラウンドで進み、
            この操作は取り消し・復元できません。
          </Alert>

          <GroupDeletionImpactState preview={preview} previewError={previewError} />

          <Typography sx={{ color: "text.secondary" }} variant="body2">
            users と Clerk アカウントは削除されません。ほかのグループにも影響しません。
          </Typography>

          <GroupDeletionConfirmationField
            confirmationName={confirmationName}
            confirming={confirming}
            groupName={groupName}
            onConfirmationNameChange={onConfirmationNameChange}
            preview={preview}
            previewError={previewError}
          />
        </Stack>
      </DialogContent>
      <GroupDeletionDialogActions
        confirming={confirming}
        isNameMatched={isNameMatched}
        onCancel={onCancel}
        onConfirm={onConfirm}
        preview={preview}
        previewError={previewError}
      />
    </Dialog>
  );
}
