import {
  Box,
  Button,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { PageResult } from "../types";
import { SEARCH_PAGE_SIZE } from "./useSystemAdminPagedSearch";
import { SystemAdminLedgerList, SystemAdminSection } from "./SystemAdminPageFrame";

/** 検索条件の入力フォームを表示する。 */
export function SystemAdminSearchForm<TType extends string>({
  inputLabel,
  inputName,
  isLoading,
  onQueryChange,
  onQueryTypeChange,
  onSubmit,
  options,
  query,
  queryType,
  selectLabelId,
}: {
  inputLabel: string;
  inputName: string;
  isLoading: boolean;
  onQueryChange: (query: string) => void;
  onQueryTypeChange: (queryType: TType) => void;
  onSubmit: () => void;
  options: Array<{ value: TType; label: string }>;
  query: string;
  queryType: TType;
  selectLabelId: string;
}) {
  return (
    <SystemAdminSection title="検索条件">
      <Box
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <Stack
          direction={{ xs: "column", md: "row" }}
          spacing={2}
          sx={{ alignItems: { md: "flex-end" } }}
        >
          <FormControl sx={{ minWidth: 160 }}>
            <InputLabel id={selectLabelId}>検索対象</InputLabel>
            <Select
              label="検索対象"
              labelId={selectLabelId}
              value={queryType}
              onChange={(event) => onQueryTypeChange(event.target.value as TType)}
            >
              {options.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            autoComplete="off"
            fullWidth
            helperText="未入力で検索すると新しい順に一覧表示します"
            label={inputLabel}
            name={inputName}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
          <Button disabled={isLoading} type="submit" variant="contained">
            {isLoading ? <CircularProgress aria-label="検索中" size={20} /> : "検索"}
          </Button>
        </Stack>
      </Box>
    </SystemAdminSection>
  );
}

/** ページングつき検索結果の件数・行・移動操作を表示する。 */
export function SystemAdminSearchResults<TItem>({
  cursorHistory,
  emptyState,
  isLoading,
  listLabel,
  onNextPage,
  onPrevPage,
  renderItem,
  result,
}: {
  cursorHistory: (string | null)[];
  emptyState: React.ReactNode;
  isLoading: boolean;
  listLabel: string;
  onNextPage: () => void;
  onPrevPage: () => void;
  renderItem: (item: TItem) => React.ReactNode;
  result: PageResult<TItem>;
}) {
  if (result.page.length === 0) return <>{emptyState}</>;
  const resultStart = cursorHistory.length * SEARCH_PAGE_SIZE + 1;
  const resultEnd = resultStart + result.page.length - 1;
  return (
    <SystemAdminSection title="検索結果">
      <Stack aria-live="polite" spacing={1}>
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          {resultStart}〜{resultEnd}件目を表示
          {result.isDone ? "（最後のページです）" : "（続きがあります）"}
        </Typography>
        {isLoading ? (
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            読み込んでいます…
          </Typography>
        ) : null}
        <SystemAdminLedgerList label={listLabel}>
          {result.page.map(renderItem)}
        </SystemAdminLedgerList>
        <Stack direction="row" spacing={1}>
          {cursorHistory.length > 0 ? (
            <Button disabled={isLoading} onClick={onPrevPage} variant="outlined">
              前のページ
            </Button>
          ) : null}
          {!result.isDone ? (
            <Button disabled={isLoading} onClick={onNextPage} variant="outlined">
              次のページ
            </Button>
          ) : null}
        </Stack>
      </Stack>
    </SystemAdminSection>
  );
}

/** 初回検索中の状態を表示する。 */
export function SystemAdminInitialSearchLoading() {
  return (
    <Typography aria-live="polite" sx={{ color: "text.secondary" }} role="status" variant="body2">
      検索しています…
    </Typography>
  );
}
