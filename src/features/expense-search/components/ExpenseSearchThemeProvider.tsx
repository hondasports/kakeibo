import type { ReactNode } from "react";
import { createTheme, ThemeProvider, type Theme } from "@mui/material/styles";
import { focusVisibleOutlineStyle, QuietInteractionThemeProvider } from "../../ui";

function buttonBaseFocusVisibleStyles({ theme }: { theme: Theme }) {
  const outline = { ...focusVisibleOutlineStyle, outlineColor: theme.palette.primary.main };
  return {
    "&:focus-visible": outline,
    "&.Mui-focusVisible": outline,
  };
}

const expenseSearchFocusOverrides = {
  components: {
    MuiButtonBase: {
      styleOverrides: {
        root: buttonBaseFocusVisibleStyles,
      },
    },
  },
};

function createExpenseSearchTheme(theme: Theme) {
  return createTheme(theme, expenseSearchFocusOverrides);
}

/** 履歴検索だけに、静かな操作感と共有のfocus-visible輪郭を適用する。 */
export function ExpenseSearchThemeProvider({ children }: { children: ReactNode }) {
  return (
    <QuietInteractionThemeProvider>
      <ThemeProvider theme={createExpenseSearchTheme}>{children}</ThemeProvider>
    </QuietInteractionThemeProvider>
  );
}
