import {
  Alert,
  Box,
  Button,
  CircularProgress,
  InputAdornment,
  Skeleton,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { formatYen } from "../../../../lib/domain/common/currency";
import { MAX_MONTHLY_INCOME_YEN } from "../../../../lib/domain/users/rules";
import type { useMonthlyIncomeSettings } from "./useMonthlyIncomeSettings";

type MonthlyIncomeSettings = ReturnType<typeof useMonthlyIncomeSettings>;

/** 月収入設定の読み込み状態を表示する。 */
export function MonthlyIncomeSettingsLoadingState() {
  return (
    <Stack aria-label="月収入の設定を読み込んでいます" spacing={2}>
      <Skeleton height={30} width="30%" />
      <Skeleton height={56} variant="rounded" />
    </Stack>
  );
}

/** 月収入設定の説明を表示する。 */
export function MonthlyIncomeSettingsHeading() {
  return (
    <Box>
      <Typography component="h2" variant="h5">
        月収入
      </Typography>
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        給与などの固定収入を登録します。現在、この値は集計には使われません。
      </Typography>
    </Box>
  );
}

/** 月収入の現在値・入力欄・保存操作を表示する。 */
export function MonthlyIncomeSettingsControls({ settings }: { settings: MonthlyIncomeSettings }) {
  return (
    <Box className="settings-row">
      <Typography sx={{ fontWeight: 700 }} variant="body2">
        月収入
      </Typography>
      <Typography aria-live="polite">
        {settings.savedIncome === null ? "未設定" : formatYen(settings.savedIncome)}
      </Typography>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
        <TextField
          disabled={settings.isSaving}
          error={settings.inputError}
          fullWidth
          helperText={
            settings.inputError
              ? `月収入は 0 円から ${MAX_MONTHLY_INCOME_YEN.toLocaleString("ja-JP")} 円まで整数で入れられます`
              : "空欄にすると未設定に戻ります"
          }
          id="monthly-income"
          label="月収入"
          onChange={(event) => settings.setIncomeText(event.target.value)}
          slotProps={{
            input: {
              endAdornment: <InputAdornment position="end">円</InputAdornment>,
              inputProps: { inputMode: "numeric", min: 0 },
            },
          }}
          type="number"
          value={settings.incomeText}
        />
        <Button
          disabled={settings.isSaving || !settings.isDirty || settings.inputError}
          onClick={settings.handleSave}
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
  );
}

/** 月収入設定の保存結果を通知する。 */
export function MonthlyIncomeSettingsFeedbackSnackbar({
  settings,
}: {
  settings: MonthlyIncomeSettings;
}) {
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
