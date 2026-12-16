import { type FormEvent, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  InputAdornment,
  Link,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { EXPENSE_ENTRY_TITLE_MAX_LENGTH } from "../../../../lib/domain/expenseEntries/expenseEntryItem";
import { formatYen } from "../../../../lib/domain/common/currency";
import { designTokens } from "../../../designTokens";
import { stickyBottomBarSx } from "../../expense-entry";
import { useFirstEntryDate, type FirstEntryDateOption } from "../hooks/useFirstEntryDate";
import {
  type FirstEntryCategory,
  type FirstEntrySaved,
  useFirstEntrySubmit,
} from "../hooks/useFirstEntrySubmit";

export type { FirstEntryDateOption };

type FirstEntryFormProps = {
  categories: readonly FirstEntryCategory[];
  dateOptions: readonly FirstEntryDateOption[];
  defaultDate: string;
  /** 今週のセッションを取り直し中（今日が週セッションの範囲外）のとき true */
  isWeekUpdating?: boolean;
  /** 日付未選択のまま保存するときに、保存時点のデフォルト日付を取得する。未指定なら defaultDate を使う */
  resolveDefaultDate?: () => string;
  /** 保存時に表示中のデフォルト日付と現在日付がずれていたとき、親に日付の再同期を依頼する */
  onDateSyncNeeded?: () => void;
  /** 次の入力（金額の入力開始）を伝える。帯の「保存」の目印を外すのに使う */
  onEditStart: () => void;
  onSaved: (saved: FirstEntrySaved) => void;
};

/** 種類（支出カテゴリ）の選択。1つは必ず選ばれている。 */
function CategoryChoice({
  categories,
  disabled,
  onChange,
  value,
}: {
  categories: readonly FirstEntryCategory[];
  disabled?: boolean;
  onChange: (categoryId: string) => void;
  value: string;
}) {
  return (
    <Box>
      <Typography
        color="text.secondary"
        component="p"
        id="first-entry-category-label"
        sx={{ mb: 1, typography: "caption" }}
      >
        種類
      </Typography>
      <ToggleButtonGroup
        aria-labelledby="first-entry-category-label"
        disabled={disabled}
        exclusive
        onChange={(_event, next: string | null) => {
          if (next) onChange(next);
        }}
        sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}
        value={value}
      >
        {categories.map((category) => (
          <ToggleButton
            disableRipple
            key={category._id}
            sx={{
              border: "1px solid",
              borderColor: "divider",
              // ToggleButtonGroup が隣接ボタンの角丸と左罫線を消すため、ボタンごとに戻す
              "&&": {
                borderRadius: designTokens.radius.pill,
                borderLeft: "1px solid",
                borderLeftColor: "divider",
                m: 0,
              },
              color: "text.primary",
              minHeight: designTokens.size.buttonMinHeightSp,
              typography: "body2",
              px: 2,
              py: 0,
              "&.Mui-selected, &.Mui-selected:hover": {
                bgcolor: "primary.main",
                borderColor: "primary.main",
                color: "primary.contrastText",
                fontWeight: 700,
              },
            }}
            value={category._id}
          >
            {category.name}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Box>
  );
}

/** カテゴリが0件のときの案内。 */
function NoCategoryNotice() {
  return (
    <Alert severity="info" variant="outlined">
      支出の種類（カテゴリ）がまだありません。{" "}
      <Link component={RouterLink} to="/settings">
        カテゴリを設定する
      </Link>
    </Alert>
  );
}

/**
 * 今日の1件の入力。金額と種類だけで保存でき、お店・日付は補助。
 * 保存後は金額とお店を空に戻し、種類と日付は続けて使えるよう残す。
 */
export function FirstEntryForm({
  categories,
  dateOptions,
  defaultDate,
  isWeekUpdating = false,
  resolveDefaultDate,
  onDateSyncNeeded,
  onEditStart,
  onSaved,
}: FirstEntryFormProps) {
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState<string>(categories[0]?._id ?? "");
  const [shopName, setShopName] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const {
    canSaveDate,
    clearDateSyncNotice,
    confirmDateForSubmit,
    dateNotice,
    displayedDate,
    isSelectedDateStale,
    isWeekDatePending,
    selectDate,
    staleDateHelperText,
  } = useFirstEntryDate({
    dateOptions,
    defaultDate,
    isWeekUpdating,
    resolveDefaultDate,
    onDateSyncNeeded,
  });
  const { amountError, clearAmountError, clearSubmitError, hasSubmitError, isSubmitting, submit } =
    useFirstEntrySubmit({ onSaved });

  const selectedCategory =
    categories.find((category) => category._id === categoryId) ?? categories[0];
  const isUnavailable = categories.length === 0;
  const isSaveDisabled = isUnavailable || isSubmitting || !canSaveDate;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedCategory || isSaveDisabled) return;
    const dateForSubmit = confirmDateForSubmit();
    if (!dateForSubmit) return;
    const saved = await submit({
      amount,
      category: selectedCategory,
      date: dateForSubmit,
      shopName,
    });
    if (!saved) return;
    const dateLabel =
      dateOptions.find((option) => option.isoDate === saved.date)?.label ?? saved.date;
    setSavedMessage(`${dateLabel} に ${formatYen(saved.amountYen)} を記録しました。`);
    setAmount("");
    setShopName("");
  };

  return (
    <Box component="form" noValidate onSubmit={handleSubmit}>
      <Stack spacing={2.5}>
        <TextField
          autoComplete="off"
          disabled={isSubmitting}
          error={amountError !== ""}
          fullWidth
          helperText={amountError || undefined}
          label="金額"
          name="amount"
          onChange={(event) => {
            setAmount(event.target.value);
            clearAmountError();
            clearSubmitError();
            setSavedMessage("");
            clearDateSyncNotice();
            onEditStart();
          }}
          slotProps={{
            htmlInput: { inputMode: "numeric", pattern: "[0-9]*" },
            input: {
              endAdornment: <InputAdornment position="end">円</InputAdornment>,
              sx: {
                fontSize: designTokens.typography.h4.fontSize,
                fontVariantNumeric: "tabular-nums",
                fontWeight: 700,
              },
            },
          }}
          value={amount}
        />

        {isUnavailable ? (
          <NoCategoryNotice />
        ) : (
          <CategoryChoice
            categories={categories}
            disabled={isSubmitting}
            onChange={(nextCategoryId) => {
              setCategoryId(nextCategoryId);
              clearSubmitError();
              clearDateSyncNotice();
            }}
            value={selectedCategory?._id ?? ""}
          />
        )}

        <Stack direction="row" spacing={1.5}>
          <TextField
            autoComplete="off"
            disabled={isSubmitting}
            fullWidth
            label="お店（任意）"
            name="shopName"
            onChange={(event) => {
              setShopName(event.target.value);
              clearSubmitError();
              clearDateSyncNotice();
            }}
            size="small"
            slotProps={{ htmlInput: { maxLength: EXPENSE_ENTRY_TITLE_MAX_LENGTH } }}
            value={shopName}
          />
          <TextField
            disabled={isSubmitting || isWeekDatePending}
            error={!isWeekDatePending && isSelectedDateStale}
            fullWidth
            helperText={staleDateHelperText || undefined}
            label="日付"
            name="date"
            onChange={(event) => {
              if (!event.target.value) return;
              selectDate(event.target.value);
              clearSubmitError();
            }}
            select
            size="small"
            slotProps={{ select: { native: true } }}
            value={displayedDate}
          >
            {isWeekDatePending ? (
              <option disabled value="">
                今週の日付を更新中…
              </option>
            ) : isSelectedDateStale ? (
              <option disabled value="">
                選び直してください
              </option>
            ) : null}
            {dateOptions.map((option) => (
              <option key={option.isoDate} value={option.isoDate}>
                {option.label}
              </option>
            ))}
          </TextField>
        </Stack>

        {dateNotice ? (
          <Alert severity="info" variant="outlined">
            {dateNotice}
          </Alert>
        ) : null}

        {hasSubmitError ? (
          <Alert role="alert" severity="error" variant="outlined">
            保存できませんでした。通信状況を確認して、もう一度「保存する」を押してください。入力内容はそのまま残っています。
          </Alert>
        ) : null}

        <Box aria-live="polite" role="status">
          {savedMessage ? (
            <Typography sx={{ fontWeight: 700 }} variant="body2">
              {savedMessage}
            </Typography>
          ) : null}
        </Box>

        {/* スマホでは保存ボタンを画面下に固定し、お店・日付まで送らなくても親指で押せるようにする */}
        <Box sx={stickyBottomBarSx}>
          <Button
            disableElevation
            disabled={isSaveDisabled}
            fullWidth
            size="large"
            startIcon={isSubmitting ? <CircularProgress color="inherit" size={16} /> : undefined}
            sx={{ minHeight: designTokens.size.buttonMinHeightSp }}
            type="submit"
            variant="contained"
          >
            {isSubmitting ? "保存しています" : "保存する"}
          </Button>
        </Box>
      </Stack>
    </Box>
  );
}
