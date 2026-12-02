import { Link as RouterLink } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { EntryTypeFilter, useExportCsv } from "./useExportCsv";

type ExportCsvState = ReturnType<typeof useExportCsv>;

/** データ書き出し画面の説明を表示する。 */
export function ExportPageHeading() {
  return (
    <Box>
      <Typography component="h1" variant="h5">
        データの書き出し
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 0.75 }} variant="body2">
        現在のグループの支出・収入をCSVで書き出します。バックアップや他サービスへの移行に使えます。
      </Typography>
    </Box>
  );
}

/** 書き出し期間と対象データの入力欄を表示する。 */
export function ExportRangeFields({ exportCsv }: { exportCsv: ExportCsvState }) {
  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
      <TextField
        fullWidth
        label="開始日"
        onChange={(event) => exportCsv.setStartDate(event.target.value)}
        slotProps={{ inputLabel: { shrink: true } }}
        type="date"
        value={exportCsv.startDate}
      />
      <TextField
        error={exportCsv.rangeInvalid}
        fullWidth
        helperText={exportCsv.rangeInvalid ? "開始日は終了日以前の日付を指定してください" : " "}
        label="終了日"
        onChange={(event) => exportCsv.setEndDate(event.target.value)}
        slotProps={{ inputLabel: { shrink: true } }}
        type="date"
        value={exportCsv.endDate}
      />
      <TextField
        fullWidth
        label="対象データ"
        onChange={(event) => exportCsv.setEntryType(event.target.value as EntryTypeFilter)}
        select
        value={exportCsv.entryType}
      >
        <MenuItem value="all">支出と収入</MenuItem>
        <MenuItem value="expense">支出のみ</MenuItem>
        <MenuItem value="income">収入のみ</MenuItem>
      </TextField>
    </Stack>
  );
}

/** 書き出し中・失敗・完了の状態を表示する。 */
export function ExportStatusMessages({ exportCsv }: { exportCsv: ExportCsvState }) {
  return (
    <>
      {exportCsv.isExporting && <LinearProgress aria-label="書き出し中" />}
      {exportCsv.error && (
        <Alert severity="error" variant="outlined">
          {exportCsv.error}
        </Alert>
      )}
      {exportCsv.doneMessage && (
        <Alert severity="success" variant="outlined">
          {exportCsv.doneMessage}
        </Alert>
      )}
    </>
  );
}

/** CSV書き出しと設定画面への操作を表示する。 */
export function ExportActions({ exportCsv }: { exportCsv: ExportCsvState }) {
  return (
    <Stack direction="row" spacing={1.5}>
      <Button
        disabled={!exportCsv.canRun}
        onClick={() => void exportCsv.handleExport()}
        sx={{ minHeight: 44 }}
        variant="contained"
      >
        {exportCsv.isExporting ? "書き出し中…" : "CSVをダウンロード"}
      </Button>
      <Button component={RouterLink} sx={{ minHeight: 44 }} to="/settings" variant="text">
        設定へ戻る
      </Button>
    </Stack>
  );
}

/** データ書き出しフォームを表示する。 */
export function ExportFormCard({ exportCsv }: { exportCsv: ExportCsvState }) {
  return (
    <Paper className="settings-ledger-section" elevation={0} sx={{ p: 2.5 }}>
      <Stack spacing={2.5}>
        <ExportRangeFields exportCsv={exportCsv} />
        <ExportStatusMessages exportCsv={exportCsv} />
        <ExportActions exportCsv={exportCsv} />
      </Stack>
    </Paper>
  );
}
