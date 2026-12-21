import { designTokens } from "../../designTokens";

export const recordSecondaryLineMinHeight = `${designTokens.typography.caption.lineHeight}em`;

export const recordPrimaryLineMinHeight = {
  xs: recordSecondaryLineMinHeight,
  md: `${designTokens.typography.body2.lineHeight}em`,
} as const;
