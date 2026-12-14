import type { ReactNode } from "react";
import { createTheme, ThemeProvider, type Theme } from "@mui/material/styles";
import { designTokens } from "../../../designTokens";

const standardEasing = `cubic-bezier(${designTokens.motion.easing.standard.join(", ")})`;

const settingsLedgerThemeOverrides = {
  motion: {
    reducedMotion: "system" as const,
  },
  // 波紋を消した分、キーボードフォーカスはtheme標準の輪で必ず示す。
  // 確認dialogはbody直下にportalされて .settings-ledger のCSSが届かないため、
  // theme側で有効化してportal内にも適用されるようにする。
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

function createSettingsLedgerTheme(theme: Theme) {
  return createTheme(theme, settingsLedgerThemeOverrides);
}

/** 設定台帳だけに、静かな操作感と OS の reduced motion 設定を適用する。 */
export function SettingsLedgerThemeProvider({ children }: { children: ReactNode }) {
  return <ThemeProvider theme={createSettingsLedgerTheme}>{children}</ThemeProvider>;
}
