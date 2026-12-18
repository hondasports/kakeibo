import { describe, expect, it } from "vitest";
import { designTokens } from "../../designTokens";
import {
  motionTransitions,
  reducedMotionTransitionNoneSx,
  resolveMotionTransition,
} from "./motionTransitions";

describe("motionTransitions", () => {
  it("reduced motion用にtransitionを止める共通sxを提供する", () => {
    expect(reducedMotionTransitionNoneSx).toEqual({
      "@media (prefers-reduced-motion: reduce)": {
        transition: "none",
      },
    });
  });

  it("通常時は指定したtransitionを返し、reduced motion時はnoneを返す", () => {
    expect(resolveMotionTransition(motionTransitions.backgroundColor, false)).toBe(
      `background-color ${designTokens.motion.duration.short}ms var(--motion-easing-standard)`,
    );
    expect(resolveMotionTransition(motionTransitions.backgroundColor, true)).toBe("none");
  });
});
