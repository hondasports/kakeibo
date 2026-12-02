import { Stack } from "@mui/material";
import { useMonthlyIncomeSettings } from "./useMonthlyIncomeSettings";
import {
  MonthlyIncomeSettingsControls,
  MonthlyIncomeSettingsFeedbackSnackbar,
  MonthlyIncomeSettingsHeading,
  MonthlyIncomeSettingsLoadingState,
} from "./MonthlyIncomeSettingsSections";

export function MonthlyIncomeSettingsPanel() {
  const settings = useMonthlyIncomeSettings();
  if (settings.userProfile === undefined) return <MonthlyIncomeSettingsLoadingState />;
  return (
    <Stack spacing={2.5}>
      <MonthlyIncomeSettingsHeading />
      <MonthlyIncomeSettingsControls settings={settings} />
      <MonthlyIncomeSettingsFeedbackSnackbar settings={settings} />
    </Stack>
  );
}
