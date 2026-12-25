import { Box, Button, Stack, Typography } from "@mui/material";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";

type QueueItemPreviewButtonProps = {
  canPreview: boolean;
  previewImageDataUrl?: string;
  imageAlt: string;
  previewButtonLabel: string;
  onOpen: () => void;
  onImageError: () => void;
};

/** キュー明細の画像プレビュー開始ボタンを表示する。 */
export function QueueItemPreviewButton({
  canPreview,
  previewImageDataUrl,
  imageAlt,
  previewButtonLabel,
  onOpen,
  onImageError,
}: QueueItemPreviewButtonProps) {
  if (!canPreview) {
    return (
      <Button
        aria-label={previewButtonLabel}
        disabled
        sx={{
          border: 1,
          borderColor: "divider",
          borderRadius: 1,
          flex: "0 0 auto",
          minWidth: 64,
          p: 0.5,
        }}
        type="button"
      >
        <Stack spacing={0.25} sx={{ alignItems: "center", justifyContent: "center" }}>
          <ImageOutlinedIcon color="disabled" fontSize="small" />
          <Typography sx={{ color: "text.secondary" }} variant="caption">
            画像なし
          </Typography>
        </Stack>
      </Button>
    );
  }

  return (
    <Button
      aria-label={previewButtonLabel}
      onClick={onOpen}
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
        flex: "0 0 auto",
        minWidth: 64,
        p: 0.5,
      }}
      type="button"
    >
      <Box
        alt={imageAlt}
        component="img"
        onError={onImageError}
        src={previewImageDataUrl}
        sx={{
          borderRadius: 0.5,
          display: "block",
          height: 64,
          objectFit: "cover",
          width: 64,
        }}
      />
    </Button>
  );
}
