import type { SxProps, Theme } from "@mui/material/styles";

// 視覚的には隠しつつ、スクリーンリーダーには読み上げさせるための定番スタイル
export const visuallyHiddenSx = {
  position: "absolute",
  width: "1px",
  height: "1px",
  padding: 0,
  margin: "-1px",
  overflow: "hidden",
  clip: "rect(0, 0, 0, 0)",
  whiteSpace: "nowrap",
  border: 0,
} satisfies SxProps<Theme>;
