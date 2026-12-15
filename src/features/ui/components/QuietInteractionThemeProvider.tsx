import type { ReactNode } from "react";
import { createTheme, ThemeProvider, type Theme } from "@mui/material/styles";
import { designTokens } from "../../../designTokens";

const standardEasing = `cubic-bezier(${designTokens.motion.easing.standard.join(", ")})`;

const quietInteractionThemeOverrides = {
  motion: {
    reducedMotion: "system" as const,
  },
  // 波紋を消した分、キーボードフォーカスはtheme標準の輪で必ず示す。
  // 確認dialogはbody直下にportalされても、theme側で有効化しておけばportal内へ適用される。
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

function createQuietInteractionTheme(theme: Theme) {
  return createTheme(theme, quietInteractionThemeOverrides);
}

/** 作業台・台帳系の画面に、静かな操作感と OS の reduced motion 設定を適用する。 */
export function QuietInteractionThemeProvider({ children }: { children: ReactNode }) {
  return <ThemeProvider theme={createQuietInteractionTheme}>{children}</ThemeProvider>;
}
