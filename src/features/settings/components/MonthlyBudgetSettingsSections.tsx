import {
  Alert,
  Button,
  CircularProgress,
  Skeleton,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { formatYen } from "../../../../lib/domain/common/currency";

/** 月予算の説明文を表示する。 */
export function MonthlyBudgetDescription() {
  return (
    <>
      <Typography component="h2" variant="h5">
        月予算
      </Typography>
      <Typography color="text.secondary" variant="body2">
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

/** ownerが月予算を入力・保存するフォームを表示する。 */
export function MonthlyBudgetOwnerForm({
  dirty,
  input,
  inputError,
  isSaving,
  onInputChange,
  onSave,
}: {
  dirty: boolean;
  input: string;
  inputError: boolean;
  isSaving: boolean;
  onInputChange: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
      <TextField
        error={inputError}
        fullWidth
        helperText={
          inputError ? "0〜999,999,999円の整数で入力してください" : "空欄で保存すると解除します"
        }
        slotProps={{ htmlInput: { inputMode: "numeric", pattern: "[0-9]*" } }}
        label="月予算（円）"
        onChange={(event) => onInputChange(event.target.value)}
        size="small"
        value={input}
      />
      <Button
        disabled={inputError || !dirty || isSaving}
        onClick={onSave}
        sx={{ minHeight: 44, minWidth: 96 }}
        variant="contained"
      >
        {isSaving ? <CircularProgress size={20} /> : "保存"}
      </Button>
    </Stack>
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
  feedback: { message: string; severity: "success" | "error" } | null;
  onClose: () => void;
}) {
  return (
    <Snackbar autoHideDuration={4000} onClose={onClose} open={feedback !== null}>
      <Alert onClose={onClose} severity={feedback?.severity} variant="filled">
        {feedback?.message}
      </Alert>
    </Snackbar>
  );
}
