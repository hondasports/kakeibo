const focusVisibleOutline = {
  outline: "2px solid",
  outlineColor: "primary.main",
  outlineOffset: "2px",
} as const;

const focusVisibleInnerOutline = {
  ...focusVisibleOutline,
  outlineOffset: "-2px",
} as const;

export const focusVisibleOutlineStyle = focusVisibleOutline;

export const focusVisibleOutlineSx = {
  "&:focus-visible": focusVisibleOutline,
  "&.Mui-focusVisible": focusVisibleOutline,
} as const;

export const focusVisibleInnerOutlineSx = {
  "&:focus-visible": focusVisibleInnerOutline,
  "&.Mui-focusVisible": focusVisibleInnerOutline,
} as const;
