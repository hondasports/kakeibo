import { Alert, Box, Skeleton, Stack, Typography } from "@mui/material";
import { lineLinkFeedbackMessages } from "./lineLinkFeedback";
import { LineLinkStatusRow, LineLinkUnlinkDialog } from "./LineLinkSettingsSections";
import { useLineLinkSettings } from "./useLineLinkSettings";

/** LINE連携設定の状態表示と操作ダイアログを組み立てる。 */
export function LineLinkSettingsPanel() {
  const link = useLineLinkSettings();
  if (link.status === undefined) {
    return (
      <Stack aria-label="LINE連携を読み込んでいます" spacing={2}>
        <Skeleton height={30} width="30%" />
        <Skeleton height={48} variant="rounded" />
      </Stack>
    );
  }
  const linked = link.status.status === "linked";
  const multiple = link.status.status === "multiple";
  return (
    <Stack spacing={2.5}>
      <Box>
        <Typography component="h2" variant="h5">
          LINE連携
        </Typography>
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          LINEから家計を確認できるように、あなたのLINEアカウントを連携します。
        </Typography>
      </Box>
      <LineLinkStatusRow
        linked={linked}
        multiple={multiple}
        starting={link.starting}
        unlinking={link.unlinking}
        onBeginLink={() => void link.beginLink()}
        onOpenUnlink={() => link.setConfirmOpen(true)}
      />
      {link.feedback && (link.feedback !== "success" || linked) ? (
        <Alert
          aria-live="polite"
          onClose={() => link.setFeedback(null)}
          severity={lineLinkFeedbackMessages[link.feedback].severity}
        >
          {lineLinkFeedbackMessages[link.feedback].message}
        </Alert>
      ) : null}
      <LineLinkUnlinkDialog
        open={link.confirmOpen}
        unlinking={link.unlinking}
        onClose={() => link.setConfirmOpen(false)}
        onConfirm={() => void link.confirmUnlink()}
      />
    </Stack>
  );
}
