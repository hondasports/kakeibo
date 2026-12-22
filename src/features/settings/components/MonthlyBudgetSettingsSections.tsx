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
import type { SaveFeedbackSeverity } from "../../ui/feedback";
import { formatYen } from "../../../../lib/domain/common/currency";
import { MAX_MONTHLY_BUDGET_YEN } from "../../../../lib/domain/groups/monthlyBudget";

/** 月予算の説明文を表示する。 */
export function MonthlyBudgetDescription() {
  return (
    <>
      <Typography component="h2" variant="h5">
        月予算
      </Typography>
      <Typography sx={{ color: "text.secondary" }} variant="body2">
        月ごとの支出の上限。月次サマリーとダッシュボードで消化率と残額を確認できます。
      </Typography>
    </>
  );
}

/** 非ownerへ現在の月予算と権限制約を表示する。 */
export function MonthlyBudgetReadOnlyNotice({
  monthlyBudgetYen,
}: {
  monthlyBudgetYen?: number | null;
}) {
  return (
    <Alert severity="info" variant="outlined">
      月予算の変更はグループのオーナーのみ行えます。現在の予算:{" "}
      {monthlyBudgetYen != null ? formatYen(monthlyBudgetYen) : "未設定"}
    </Alert>
  );
}

/** ownerが月予算の現在値・入力・保存操作を表示する（月収入と同じ3列の行）。 */
export function MonthlyBudgetOwnerForm({
  dirty,
  input,
  inputError,
  isSaving,
  monthlyBudgetYen,
  onInputChange,
  onSave,
}: {
  dirty: boolean;
  input: string;
  inputError: boolean;
  isSaving: boolean;
  monthlyBudgetYen?: number | null;
  onInputChange: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <Box className="settings-row">
      <Typography sx={{ fontWeight: 700 }} variant="body2">
        月予算
      </Typography>
      <Typography aria-live="polite">
        {monthlyBudgetYen != null ? formatYen(monthlyBudgetYen) : "未設定"}
      </Typography>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
        <TextField
          error={inputError}
          fullWidth
          helperText={
            inputError
              ? `月予算は 0 円から ${MAX_MONTHLY_BUDGET_YEN.toLocaleString("ja-JP")} 円まで整数で入れられます`
              : "空欄にすると予算を解除します"
          }
          id="monthly-budget"
          label="月予算"
          onChange={(event) => onInputChange(event.target.value)}
          slotProps={{
            htmlInput: { inputMode: "numeric", pattern: "[0-9]*" },
            input: {
              endAdornment: <InputAdornment position="end">円</InputAdornment>,
            },
          }}
          value={input}
        />
        <Button
          disabled={inputError || !dirty || isSaving}
          onClick={onSave}
          startIcon={isSaving ? <CircularProgress size={16} /> : undefined}
          variant="contained"
        >
          {isSaving ? "保存中…" : "変更を保存"}
        </Button>
      </Stack>
      {dirty && !isSaving ? (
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

/** 権限に応じた月予算設定UIを表示する。 */
export function MonthlyBudgetEditableSection({
  dirty,
  input,
  inputError,
  isOwner,
  isSaving,
  monthlyBudgetYen,
  onInputChange,
  onSave,
}: {
  dirty: boolean;
  input: string;
  inputError: boolean;
  isOwner: boolean;
  isSaving: boolean;
  monthlyBudgetYen?: number | null;
  onInputChange: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <>
      {!isOwner && <MonthlyBudgetReadOnlyNotice monthlyBudgetYen={monthlyBudgetYen} />}
      {isOwner && (
        <MonthlyBudgetOwnerForm
          dirty={dirty}
          input={input}
          inputError={inputError}
          isSaving={isSaving}
          monthlyBudgetYen={monthlyBudgetYen}
          onInputChange={onInputChange}
          onSave={onSave}
        />
      )}
    </>
  );
}

/** 月予算取得中のplaceholderを表示する。 */
export function MonthlyBudgetLoading() {
  return <Skeleton height={40} variant="rounded" />;
}

/** 月予算保存結果を一時表示する。 */
export function MonthlyBudgetFeedbackSnackbar({
  feedback,
  onClose,
}: {
  feedback: { message: string; severity: SaveFeedbackSeverity } | null;
  onClose: () => void;
}) {
  return (
    <Snackbar autoHideDuration={4000} onClose={onClose} open={feedback !== null}>
      <Alert onClose={onClose} severity={feedback?.severity} variant="outlined">
        {feedback?.message}
      </Alert>
    </Snackbar>
  );
}
