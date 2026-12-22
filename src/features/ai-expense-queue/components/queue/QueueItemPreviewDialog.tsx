import { Box, Dialog, DialogContent, DialogTitle, IconButton, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";

type QueueItemPreviewDialogProps = {
  itemId: string;
  open: boolean;
  canPreview: boolean;
  previewImageDataUrl?: string;
  imageAlt: string;
  previewDialogLabel: string;
  onClose: () => void;
  onImageError: () => void;
};

/** レシート画像の拡大プレビューダイアログを表示する。 */
export function QueueItemPreviewDialog({
  itemId,
  open,
  canPreview,
  previewImageDataUrl,
  imageAlt,
  previewDialogLabel,
  onClose,
  onImageError,
}: QueueItemPreviewDialogProps) {
  return (
    <Dialog
      fullWidth
      maxWidth="md"
      onClose={onClose}
      open={open}
      aria-labelledby={`${itemId}-image-preview-title`}
    >
      <DialogTitle id={`${itemId}-image-preview-title`} sx={{ pr: 6 }}>
        {previewDialogLabel}
      </DialogTitle>
      <IconButton
        aria-label="プレビューを閉じる"
        onClick={onClose}
        sx={{ position: "absolute", right: 8, top: 8 }}
      >
        <CloseIcon />
      </IconButton>
      <DialogContent dividers sx={{ overscrollBehavior: "contain", textAlign: "center" }}>
        {canPreview ? (
          <Box
            alt={imageAlt}
            component="img"
            onError={onImageError}
            src={previewImageDataUrl}
            sx={{
              maxHeight: "70vh",
              maxWidth: "100%",
              objectFit: "contain",
            }}
          />
        ) : (
          <Typography sx={{ color: "text.secondary" }}>
            このセッションでは画像を表示できません
          </Typography>
        )}
      </DialogContent>
    </Dialog>
  );
}
