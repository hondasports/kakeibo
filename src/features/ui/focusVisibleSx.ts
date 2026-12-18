import type { SxProps, Theme } from "@mui/material/styles";

export const focusVisibleOutline = {
  outline: "2px solid",
  outlineColor: "primary.main",
  outlineOffset: "2px",
} as const;

export const focusVisibleInnerOutline = {
  ...focusVisibleOutline,
  outlineOffset: "-2px",
} as const;

export const focusVisibleOutlineSx = {
  "&:focus-visible": focusVisibleOutline,
  "&.Mui-focusVisible": focusVisibleOutline,
} satisfies SxProps<Theme>;

export const focusVisibleInnerOutlineSx = {
  "&:focus-visible": focusVisibleInnerOutline,
  "&.Mui-focusVisible": focusVisibleInnerOutline,
} satisfies SxProps<Theme>;
