import type { ReactNode } from "react";
import { createTheme, ThemeProvider, type Theme } from "@mui/material/styles";
import { designTokens } from "../../../designTokens";

const standardEasing = `cubic-bezier(${designTokens.motion.easing.standard.join(", ")})`;

const monthlySummaryThemeOverrides = {
  motion: {
    reducedMotion: "system" as const,
  },
  // 波紋を消した分、portal内の操作を含めてtheme標準のフォーカス輪郭を有効にする。
  focusVisible: true,
  transitions: {
    duration: {
      shortest: designTokens.motion.duration.short,
      shorter: designTokens.motion.duration.short,
      short: designTokens.motion.duration.short,
      standard: designTokens.motion.duration.medium,
      complex: designTokens.motion.duration.long,
      enteringScreen: designTokens.motion.duration.medium,
      leavingScreen: designTokens.motion.duration.short,
    },
    easing: {
      easeInOut: standardEasing,
      easeOut: standardEasing,
      easeIn: standardEasing,
      sharp: standardEasing,
    },
  },
  components: {
    MuiCollapse: {
      defaultProps: {
        easing: standardEasing,
      },
    },
    MuiButton: {
      defaultProps: {
        disableElevation: true,
      },
    },
    MuiButtonBase: {
      defaultProps: {
        disableRipple: true,
      },
    },
    MuiSwitch: {
      defaultProps: {
        disableRipple: true,
      },
    },
  },
};

function createMonthlySummaryTheme(theme: Theme) {
  return createTheme(theme, monthlySummaryThemeOverrides);
}

/** 月次サマリーだけに、静かな操作感と OS の reduced motion 設定を適用する。 */
export function MonthlySummaryThemeProvider({ children }: { children: ReactNode }) {
  return <ThemeProvider theme={createMonthlySummaryTheme}>{children}</ThemeProvider>;
}
