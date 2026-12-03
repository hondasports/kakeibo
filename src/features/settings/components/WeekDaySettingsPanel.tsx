import { Stack } from "@mui/material";
import {
  WeekDaySettingsControls,
  WeekDaySettingsFeedbackSnackbar,
  WeekDaySettingsHeading,
  WeekDaySettingsLoadingState,
} from "./WeekDaySettingsSections";
import { useWeekDaySettings } from "./useWeekDaySettings";

/** 週の開始曜日設定パネルを組み立てる。 */
export function WeekDaySettingsPanel() {
  const settings = useWeekDaySettings();

  if (settings.userProfile === undefined) return <WeekDaySettingsLoadingState />;

  return (
    <Stack spacing={2.5}>
      <WeekDaySettingsHeading />
      <WeekDaySettingsControls settings={settings} />
      <WeekDaySettingsFeedbackSnackbar settings={settings} />
    </Stack>
  );
}
