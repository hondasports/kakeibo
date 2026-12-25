import type { ReactElement, ReactNode } from "react";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { jaJP } from "@mui/x-date-pickers/locales";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import "dayjs/locale/ja";
import { theme } from "../theme";
import { QuietInteractionThemeProvider } from "../features/ui/components/QuietInteractionThemeProvider";

/** rerender時も同じTheme/Router provider構成を保つwrapper。 */
export function TestThemeRouterWrapper({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={theme}>
      <MemoryRouter>{children}</MemoryRouter>
    </ThemeProvider>
  );
}

export function renderWithProviders(ui: ReactElement) {
  return render(
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {ui}
    </ThemeProvider>,
  );
}

export function renderWithQuietTheme(ui: ReactElement) {
  return renderWithProviders(<QuietInteractionThemeProvider>{ui}</QuietInteractionThemeProvider>);
}

export function renderWithDatePickers(ui: ReactElement) {
  return renderWithProviders(
    <LocalizationProvider
      adapterLocale="ja"
      dateAdapter={AdapterDayjs}
      localeText={jaJP.components.MuiLocalizationProvider.defaultProps.localeText}
    >
      {ui}
    </LocalizationProvider>,
  );
}
