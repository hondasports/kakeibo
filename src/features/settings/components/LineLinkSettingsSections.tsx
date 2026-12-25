import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from "@mui/material";

/** LINE連携状態の説明と開始/解除操作を表示する。 */
export function LineLinkStatusRow({
  linked,
  multiple,
  starting,
  unlinking,
  onBeginLink,
  onOpenUnlink,
}: {
  linked: boolean;
  multiple: boolean;
  starting: boolean;
  unlinking: boolean;
  onBeginLink: () => void;
  onOpenUnlink: () => void;
}) {
  return (
    <Box className="settings-row line-link-settings-row">
      <Typography sx={{ fontWeight: 700 }} variant="body2">
        連携状態
      </Typography>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontWeight: 700 }} variant="body2">
          {multiple
            ? "LINE連携を確認してください"
            : linked
              ? "LINEアカウントは連携されています"
              : "LINEアカウントは連携されていません"}
        </Typography>
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          {multiple
            ? "LINE通知を受け取れません。一度連携を解除してから、もう一度連携してください。"
            : linked
              ? "解除すると、LINEからこの家計簿を参照できなくなります。"
              : "連携時にLINE Loginの認証画面へ移動します。"}
        </Typography>
      </Box>
      <Box className="line-link-settings-action">
        {linked || multiple ? (
          <Button disabled={unlinking} onClick={onOpenUnlink} variant="outlined">
            {unlinking ? "解除中…" : "連携を解除する"}
          </Button>
        ) : (
          <Button disabled={starting} onClick={onBeginLink} variant="contained">
            {starting ? (
              <>
                <CircularProgress aria-hidden="true" color="inherit" size={20} />
                <span>連携を開始中…</span>
              </>
            ) : (
              "LINEと連携する"
            )}
          </Button>
        )}
      </Box>
    </Box>
  );
}

/** LINE連携解除の確認ダイアログを表示する。 */
export function LineLinkUnlinkDialog({
  open,
  unlinking,
  onClose,
  onConfirm,
}: {
  open: boolean;
  unlinking: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog fullWidth maxWidth="xs" onClose={() => !unlinking && onClose()} open={open}>
      <DialogTitle>LINE連携を解除しますか？</DialogTitle>
      <DialogContent>
        <Typography variant="body2">
          解除後はLINEから家計簿を参照できません。LINE側のアカウントやメッセージは削除されません。
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button disabled={unlinking} onClick={onClose}>
          キャンセル
        </Button>
        <Button color="error" disabled={unlinking} onClick={onConfirm} variant="contained">
          {unlinking ? "解除中…" : "解除する"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
