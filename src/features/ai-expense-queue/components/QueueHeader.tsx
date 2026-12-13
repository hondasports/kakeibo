import { Box, Stack, Typography } from "@mui/material";
import { ImageInputButton } from "./ImageInputButton";

export function QueueHeader({
  disabled,
  inputRef,
  cameraInputRef,
  retryInputRef,
  onFilesSelected,
  onRetryFileSelected,
}: {
  disabled: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  cameraInputRef: React.RefObject<HTMLInputElement | null>;
  retryInputRef: React.RefObject<HTMLInputElement | null>;
  onFilesSelected: React.ChangeEventHandler<HTMLInputElement>;
  onRetryFileSelected: React.ChangeEventHandler<HTMLInputElement>;
}) {
  return (
    <Stack
      className="queue-header"
      direction={{ xs: "column", md: "row" }}
      spacing={1.5}
      useFlexGap
      sx={{
        justifyContent: "space-between",
        alignItems: { xs: "stretch", md: "flex-start" },
        flexWrap: "wrap",
        minWidth: 0,
      }}
    >
      <Box sx={{ flexShrink: 0, minWidth: 0 }}>
        <Typography
          component="h2"
          id="ai-expense-queue-heading"
          sx={{ whiteSpace: "nowrap" }}
          variant="h5"
        >
          レシート入力
        </Typography>
      </Box>
      <Stack
        direction={{ xs: "column", md: "row" }}
        spacing={1}
        useFlexGap
        sx={{ flexWrap: "wrap", maxWidth: "100%", minWidth: 0, width: { xs: "100%", md: "auto" } }}
      >
        <ImageInputButton
          buttonLabel="画像を読み取る"
          disabled={disabled}
          inputLabel="読み取り用画像を追加"
          inputRef={inputRef}
          onFilesSelected={onFilesSelected}
          variant="contained"
        />
        <ImageInputButton
          buttonLabel="カメラで撮影"
          disabled={disabled}
          inputLabel="読み取り用カメラ画像を追加"
          inputRef={cameraInputRef}
          onFilesSelected={onFilesSelected}
          variant="outlined"
          capture
        />
      </Stack>
      <input
        accept="image/*"
        aria-label="再撮影する画像を選択"
        capture="environment"
        className="visually-hidden-file-input"
        onChange={onRetryFileSelected}
        ref={retryInputRef}
        tabIndex={-1}
        type="file"
      />
    </Stack>
  );
}
