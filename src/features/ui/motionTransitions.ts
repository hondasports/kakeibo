import type { SxProps, Theme } from "@mui/material/styles";
import { designTokens } from "../../designTokens";

const standardEasing = "var(--motion-easing-standard)";

function createStandardMotionTransition(properties: readonly string[], duration: number) {
  return properties.map((property) => `${property} ${duration}ms ${standardEasing}`).join(", ");
}

export const motionTransitions = {
  backgroundColor: createStandardMotionTransition(
    ["background-color"],
    designTokens.motion.duration.short,
  ),
  colorAndBackground: createStandardMotionTransition(
    ["color", "background-color"],
    designTokens.motion.duration.short,
  ),
  colorBackgroundAndBorder: createStandardMotionTransition(
    ["color", "background-color", "border-color"],
    designTokens.motion.duration.short,
  ),
  borderColorAndBoxShadow: createStandardMotionTransition(
    ["border-color", "box-shadow"],
    designTokens.motion.duration.short,
  ),
  fontSize: createStandardMotionTransition(["font-size"], designTokens.motion.duration.short),
} as const;

export function resolveMotionTransition(transition: string, shouldReduceMotion: boolean) {
  return shouldReduceMotion ? "none" : transition;
}

export const reducedMotionTransitionNoneSx = {
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
  },
} satisfies SxProps<Theme>;
