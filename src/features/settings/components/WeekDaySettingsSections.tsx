import {
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Skeleton,
  Snackbar,
  Stack,
  Typography,
} from "@mui/material";
import { motion, useReducedMotion } from "framer-motion";
import { designTokens } from "../../../designTokens";
import { WEEKDAY_LABELS } from "../../../utils/date";
import { useJapanToday } from "../../week";
import type { useWeekDaySettings } from "./useWeekDaySettings";

type WeekDaySettings = ReturnType<typeof useWeekDaySettings>;

export const WEEK_DAY_OPTIONS = [
  { value: 0, label: "日曜日" },
  { value: 1, label: "月曜日" },
  { value: 2, label: "火曜日" },
  { value: 3, label: "水曜日" },
  { value: 4, label: "木曜日" },
  { value: 5, label: "金曜日" },
  { value: 6, label: "土曜日" },
];

/** 週設定の読み込み状態を表示する。 */
export function WeekDaySettingsLoadingState() {
  return (
    <Stack aria-label="週の設定を読み込んでいます" spacing={2}>
      <Skeleton height={30} width="30%" />
      <Skeleton height={56} variant="rounded" />
    </Stack>
  );
}

/** 週設定の説明を表示する。 */
export function WeekDaySettingsHeading() {
  return (
    <Box>
      <Typography component="h2" variant="h5">
        週の設定
      </Typography>
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        週の始まりから7日間を集計します。週の終わりは自動で決まります。変更は「変更を保存」を押すまで反映されません。
      </Typography>
    </Box>
  );
}

const reorderTransition = {
  duration: designTokens.motion.duration.short / 1000,
  ease: designTokens.motion.easing.standard,
};

function orderedWeekdayValues(startDay: number) {
  return Array.from({ length: 7 }, (_, index) => (startDay + index) % 7);
}

/** 保存前の開始曜日で並んだ7日間を、週間天気と同じ静かな帯で示す。 */
function WeekDayOrderPreview({ startDay, endDay }: { startDay: number; endDay: number }) {
  const shouldReduceMotion = useReducedMotion() ?? false;
  const todayDate = useJapanToday();
  const today = new Date(`${todayDate}T00:00:00Z`).getUTCDay();
  return (
    <Box aria-live="polite" className="weekday-order-preview-wrap">
      <Typography sx={{ color: "text.secondary" }} variant="caption">
        並びプレビュー
      </Typography>
      <Box
        aria-label="週の曜日の並びプレビュー"
        className="weekday-order-preview"
        component="ol"
        data-testid="weekday-order-preview"
        role="list"
      >
        {orderedWeekdayValues(startDay).map((day) => {
          const isStart = day === startDay;
          const isEnd = day === endDay;
          const isToday = day === today;
          return (
            <motion.li
              aria-current={isToday ? "date" : undefined}
              className={[
                "weekday-order-preview-item",
                isStart ? "weekday-order-preview-item--start" : "",
                isEnd ? "weekday-order-preview-item--end" : "",
                isToday ? "weekday-order-preview-item--today" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              data-preview-motion={shouldReduceMotion ? "none" : "reorder"}
              key={day}
              layout={!shouldReduceMotion}
              transition={reorderTransition}
            >
              <span className="weekday-order-preview-day">{WEEKDAY_LABELS[day]}</span>
              <span className="weekday-order-preview-marks">
                {isStart ? <span>開始</span> : null}
                {isEnd ? <span>終了</span> : null}
                {isToday ? <span>今日</span> : null}
              </span>
            </motion.li>
          );
        })}
      </Box>
    </Box>
  );
}

/** 週の期間と開始曜日の編集操作を表示する。 */
export function WeekDaySettingsControls({ settings }: { settings: WeekDaySettings }) {
  const startLabel =
    WEEK_DAY_OPTIONS.find((day) => day.value === settings.startDay)?.label ?? "月曜日";
  const endLabel = WEEK_DAY_OPTIONS.find((day) => day.value === settings.endDay)?.label ?? "日曜日";
  return (
    <>
      <Box className="settings-row settings-week-row">
        <Typography sx={{ fontWeight: 700 }} variant="body2">
          週の期間
        </Typography>
        <Typography aria-live="polite">
          {startLabel} から {endLabel} まで
        </Typography>
        <Stack
          className="settings-week-controls"
          direction={{ xs: "column", md: "row" }}
          spacing={1.5}
        >
          <FormControl fullWidth size="small">
            <InputLabel id="week-start-day-label">週の始まり</InputLabel>
            <Select
              disabled={settings.isSaving}
              id="week-start-day"
              label="週の始まり"
              labelId="week-start-day-label"
              onChange={settings.handleStartDayChange}
              value={settings.startDay}
            >
              {WEEK_DAY_OPTIONS.map((day) => (
                <MenuItem key={day.value} value={day.value}>
                  {day.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Box
            aria-label="週の終わり"
            aria-live="polite"
            className="settings-row-status"
            sx={{
              alignItems: "center",
              border: 1,
              borderColor: "divider",
              borderRadius: 1,
              display: "flex",
              minHeight: 40,
              px: 1.5,
            }}
            role="status"
          >
            <Typography sx={{ color: "text.secondary" }} variant="body2">
              週の終わり: {endLabel}
            </Typography>
          </Box>
          <Button
            disabled={settings.isSaving || !settings.isDirty}
            onClick={() => void settings.handleSave()}
            startIcon={settings.isSaving ? <CircularProgress size={16} /> : undefined}
            variant="contained"
          >
            {settings.isSaving ? "保存中…" : "変更を保存"}
          </Button>
        </Stack>
        {settings.isDirty && !settings.isSaving ? (
          <Typography
            aria-live="polite"
            className="settings-row-note"
            color="warning.dark"
            variant="caption"
          >
            未保存の変更があります
          </Typography>
        ) : null}
      </Box>
      <WeekDayOrderPreview endDay={settings.endDay} startDay={settings.startDay} />
    </>
  );
}

/** 週設定の保存結果を通知する。 */
export function WeekDaySettingsFeedbackSnackbar({ settings }: { settings: WeekDaySettings }) {
  return (
    <Snackbar
      anchorOrigin={{ horizontal: "center", vertical: "bottom" }}
      autoHideDuration={3000}
      onClose={() => settings.setFeedback(null)}
      open={settings.feedback !== null}
    >
      <Alert
        onClose={() => settings.setFeedback(null)}
        severity={settings.feedback?.severity ?? "success"}
        variant="outlined"
      >
        {settings.feedback?.message}
      </Alert>
    </Snackbar>
  );
}
