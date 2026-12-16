import { Link as RouterLink } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Divider,
  LinearProgress,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { useReducedMotion } from "framer-motion";
import { designTokens } from "../../../designTokens";
import type { EntryTypeFilter, useExportCsv } from "./useExportCsv";

type ExportCsvState = ReturnType<typeof useExportCsv>;

const focusRingSx = {
  outline: `2px solid ${designTokens.color.primary.main}`,
  outlineOffset: 2,
} as const;

const controlMinHeightSx = {
  xs: designTokens.size.buttonMinHeightSp,
  md: designTokens.size.buttonMinHeight,
} as const;

function getActionButtonSx(shouldReduceMotion: boolean): SxProps<Theme> {
  return {
    width: { xs: "100%", md: "auto" },
    transition: shouldReduceMotion ? "none" : undefined,
    "&.Mui-focusVisible, &:focus-visible": focusRingSx,
  };
}

function useInputControlSx(): SxProps<Theme> {
  const shouldReduceMotion = useReducedMotion() ?? false;
  return {
    minHeight: controlMinHeightSx,
    transition: shouldReduceMotion ? "none" : undefined,
    "&.Mui-focused": focusRingSx,
    "& .MuiInputBase-input": {
      minHeight: controlMinHeightSx,
      boxSizing: "border-box",
      py: 0,
    },
  };
}

/** データ書き出し画面の説明を表示する。 */
export function ExportPageHeading() {
  return (
    <Box>
      <Typography component="h1" variant="h4">
        データの書き出し
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 0.75 }} variant="body2">
        期間と対象データを選んで、現在のグループの支出・収入をCSVで書き出します。バックアップや他サービスへの移行に使えます。
      </Typography>
    </Box>
  );
}

/** 1本の流れに沿った各手順の見出しを表示する。 */
function ExportStepHeading({
  description,
  id,
  title,
}: {
  description: string;
  id: string;
  title: string;
}) {
  return (
    <Box>
      <Typography component="h2" id={id} sx={{ fontWeight: 700 }} variant="h6">
        {title}
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 0.5 }} variant="body2">
        {description}
      </Typography>
    </Box>
  );
}

/** 書き出し期間の入力欄を表示する。 */
export function ExportRangeFields({ exportCsv }: { exportCsv: ExportCsvState }) {
  const inputControlSx = useInputControlSx();
  return (
    <Box
      sx={{
        alignItems: "start",
        display: "grid",
        gap: 2,
        gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
      }}
    >
      <TextField
        fullWidth
        label="開始日"
        onChange={(event) => exportCsv.setStartDate(event.target.value)}
        slotProps={{
          input: { sx: inputControlSx },
          inputLabel: { shrink: true },
        }}
        type="date"
        value={exportCsv.startDate}
      />
      <TextField
        error={exportCsv.rangeInvalid}
        fullWidth
        helperText={
          exportCsv.rangeInvalid ? (
            <Box component="span" role="alert">
              開始日は終了日以前の日付を指定してください
            </Box>
          ) : undefined
        }
        label="終了日"
        onChange={(event) => exportCsv.setEndDate(event.target.value)}
        slotProps={{
          input: { sx: inputControlSx },
          inputLabel: { shrink: true },
        }}
        type="date"
        value={exportCsv.endDate}
      />
    </Box>
  );
}

/** 書き出す対象データの選択欄を表示する。 */
export function ExportEntryTypeField({ exportCsv }: { exportCsv: ExportCsvState }) {
  const inputControlSx = useInputControlSx();
  return (
    <TextField
      fullWidth
      label="対象データ"
      onChange={(event) => exportCsv.setEntryType(event.target.value as EntryTypeFilter)}
      select
      slotProps={{
        input: { sx: inputControlSx },
        inputLabel: { shrink: true },
        select: { native: true },
      }}
      value={exportCsv.entryType}
    >
      <option value="all">支出と収入</option>
      <option value="expense">支出のみ</option>
      <option value="income">収入のみ</option>
    </TextField>
  );
}

/** 書き出し中・失敗・完了の状態を表示する。 */
export function ExportStatusMessages({ exportCsv }: { exportCsv: ExportCsvState }) {
  const shouldReduceMotion = useReducedMotion() ?? false;
  const hasVisibleFeedback = Boolean(
    exportCsv.isExporting || exportCsv.error || exportCsv.doneMessage,
  );
  const hasStatusContent = Boolean(exportCsv.isExporting || exportCsv.doneMessage);

  return (
    <Box sx={{ mt: hasVisibleFeedback ? 2 : 0 }}>
      <Box aria-atomic="true" role="status" sx={{ display: "grid", gap: 1 }}>
        {exportCsv.isExporting ? (
          <Typography sx={{ fontWeight: 700 }} variant="body2">
            書き出し中です。完了までお待ちください。
          </Typography>
        ) : null}
        {exportCsv.doneMessage ? (
          <Alert role="presentation" severity="success" variant="outlined">
            {exportCsv.doneMessage}
          </Alert>
        ) : null}
      </Box>
      {exportCsv.isExporting && !shouldReduceMotion ? (
        <LinearProgress aria-label="書き出し中" sx={{ mt: 1 }} />
      ) : null}
      {exportCsv.error ? (
        <Alert
          role="alert"
          severity="error"
          sx={{ mt: hasStatusContent ? 1.5 : 0 }}
          variant="outlined"
        >
          <Box component="span" sx={{ display: "block", fontWeight: 700 }}>
            書き出せませんでした
          </Box>
          <Box component="span" sx={{ display: "block", mt: 0.5 }}>
            {exportCsv.error}
          </Box>
          <Box component="span" sx={{ display: "block", mt: 0.5 }}>
            入力内容は残っています。条件や通信状況を確認して、もう一度「CSVをダウンロード」を押してください。
          </Box>
        </Alert>
      ) : null}
    </Box>
  );
}

/** CSV書き出しと設定画面への操作を表示する。 */
export function ExportActions({ exportCsv }: { exportCsv: ExportCsvState }) {
  const shouldReduceMotion = useReducedMotion() ?? false;
  const actionButtonSx = getActionButtonSx(shouldReduceMotion);
  return (
    <Box
      sx={{
        display: "grid",
        gap: 1.5,
        gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "auto auto" },
        justifyContent: "start",
      }}
    >
      <Button
        disabled={!exportCsv.canRun}
        disableElevation
        disableRipple
        onClick={() => void exportCsv.handleExport()}
        sx={actionButtonSx}
        variant="contained"
      >
        {exportCsv.isExporting ? "書き出し中…" : "CSVをダウンロード"}
      </Button>
      <Button
        component={RouterLink}
        disableRipple
        nativeButton={false}
        sx={actionButtonSx}
        to="/settings"
        variant="text"
      >
        設定へ戻る
      </Button>
    </Box>
  );
}

/** データ書き出しフォームを表示する。 */
export function ExportFormCard({ exportCsv }: { exportCsv: ExportCsvState }) {
  return (
    <Paper className="settings-ledger" elevation={0} sx={{ maxWidth: { md: 640 }, width: "100%" }}>
      <Box
        aria-labelledby="export-range-heading"
        className="settings-ledger-section"
        component="section"
      >
        <Stack spacing={2}>
          <ExportStepHeading
            description="書き出したい期間を開始日と終了日で指定します。"
            id="export-range-heading"
            title="1. 期間を指定する"
          />
          <ExportRangeFields exportCsv={exportCsv} />
        </Stack>
      </Box>
      <Divider />
      <Box
        aria-labelledby="export-entry-type-heading"
        className="settings-ledger-section"
        component="section"
      >
        <Stack spacing={2}>
          <ExportStepHeading
            description="CSVに含める明細の種類を選びます。"
            id="export-entry-type-heading"
            title="2. 対象データを選ぶ"
          />
          <ExportEntryTypeField exportCsv={exportCsv} />
        </Stack>
      </Box>
      <Divider />
      <Box
        aria-labelledby="export-action-heading"
        className="settings-ledger-section"
        component="section"
      >
        <Stack spacing={2}>
          <ExportStepHeading
            description="指定した条件でCSVをダウンロードします。結果はこの下に表示します。"
            id="export-action-heading"
            title="3. CSVを書き出す"
          />
          <ExportActions exportCsv={exportCsv} />
        </Stack>
        <ExportStatusMessages exportCsv={exportCsv} />
      </Box>
    </Paper>
  );
}
