import type { SxProps, Theme } from "@mui/material/styles";

const focusVisibleOutline = {
  outline: "2px solid",
  outlineColor: "primary.main",
  outlineOffset: "2px",
} as const;

const focusVisibleInnerOutline = {
  ...focusVisibleOutline,
  outlineOffset: "-2px",
} as const;

export const focusVisibleOutlineSx: SxProps<Theme> = {
  "&:focus-visible": focusVisibleOutline,
  "&.Mui-focusVisible": focusVisibleOutline,
};

export const focusVisibleInnerOutlineSx: SxProps<Theme> = {
  "&:focus-visible": focusVisibleInnerOutline,
  "&.Mui-focusVisible": focusVisibleInnerOutline,
};
