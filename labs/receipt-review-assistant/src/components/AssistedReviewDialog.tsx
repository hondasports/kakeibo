import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import DeleteIcon from "@mui/icons-material/Delete";
import UndoIcon from "@mui/icons-material/Undo";
import type {
  ReceiptReviewChange,
  ReceiptReviewCommand,
  ReceiptReviewDraft,
  ReceiptReviewItem,
  ReceiptReviewQuestion,
} from "../../shared";
import {
  AssistantPanel,
  type AssistantChatMessage,
  type ReviewHistoryEvent,
} from "./AssistantPanel";
import { ReceiptImagePreview } from "./ReceiptImagePreview";
import { CATEGORIES, DOCUMENT_TYPE_LABELS, categoryLabel, reasonLabel, yen } from "./labHelpers";

type EditableTextFieldProps = {
  fieldKey: string;
  label: string;
  value: string;
  type?: string;
  variant?: "standard" | "outlined";
  inputMode?: "numeric" | "text";
  inputTestId?: string;
  highlighted?: boolean;
  disabled?: boolean;
  error?: boolean;
  helperText?: string;
  largeHeading?: boolean;
  validate?: (value: string) => string | undefined;
  onValidationChange?: (fieldKey: string, invalid: boolean) => void;
  onCommit: (value: string) => Promise<boolean>;
};

/** Keeps local draft value while typing/IME composing, and clears dirty only after commit succeeds (f5/f14/f15). */
function EditableTextField({
  fieldKey,
  label,
  value,
  type = "text",
  variant = "outlined",
  inputMode,
  inputTestId,
  highlighted = false,
  disabled = false,
  error = false,
  helperText,
  largeHeading = false,
  validate,
  onValidationChange,
  onCommit,
}: EditableTextFieldProps) {
  const [currentValue, setCurrentValue] = useState(value);
  const [validationError, setValidationError] = useState<string | undefined>(undefined);
  const latestValueRef = useRef(currentValue);
  const focused = useRef(false);
  const dirty = useRef(false);
  const composing = useRef(false);

  latestValueRef.current = currentValue;

  useEffect(() => {
    if (!focused.current && !dirty.current) {
      setCurrentValue(value);
      setValidationError(undefined);
      onValidationChange?.(fieldKey, false);
    }
  }, [fieldKey, onValidationChange, value]);

  useEffect(() => {
    return () => {
      onValidationChange?.(fieldKey, false);
    };
  }, [fieldKey, onValidationChange]);

  const handleBlur = () => {
    focused.current = false;
    if (composing.current) return;
    if (!dirty.current) {
      setCurrentValue(value);
      return;
    }
    const committedValue = latestValueRef.current;
    const nextError = validate?.(committedValue);
    setValidationError(nextError);
    onValidationChange?.(fieldKey, Boolean(nextError));
    if (nextError) return;
    if (committedValue === value) {
      dirty.current = false;
      return;
    }
    void onCommit(committedValue).then((ok) => {
      if (ok && latestValueRef.current === committedValue) {
        dirty.current = false;
      }
    });
  };

  return (
    <TextField
      variant={variant}
      size="small"
      fullWidth
      label={label}
      type={type}
      value={currentValue}
      disabled={disabled}
      error={error || Boolean(validationError)}
      helperText={validationError ?? helperText}
      sx={(theme) => ({
        ...(largeHeading
          ? {
              "& .MuiInputBase-input": {
                fontFamily: theme.typography.h5.fontFamily,
                fontSize: theme.typography.h5.fontSize,
                fontWeight: theme.typography.h5.fontWeight,
                lineHeight: theme.typography.h5.lineHeight,
              },
            }
          : {}),
        ...(highlighted
          ? {
              "& .MuiOutlinedInput-notchedOutline": {
                borderColor: theme.palette.primary.main,
                borderWidth: 2,
              },
              bgcolor: "action.selected",
              borderRadius: 1,
            }
          : {}),
      })}
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput: {
          inputMode,
          ...(inputTestId ? { "data-testid": inputTestId } : {}),
        },
      }}
      onFocus={() => {
        focused.current = true;
      }}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
      }}
      onChange={(event) => {
        const nextVal = event.target.value;
        dirty.current = true;
        setCurrentValue(nextVal);
        const nextError = validate?.(nextVal);
        setValidationError(nextError);
        onValidationChange?.(fieldKey, Boolean(nextError));
      }}
      onBlur={handleBlur}
    />
  );
}

type AssistedReviewDialogProps = {
  draft: ReceiptReviewDraft;
  question: ReceiptReviewQuestion | null;
  assistantChanges: ReceiptReviewChange[];
  recentEvents: ReviewHistoryEvent[];
  messages: AssistantChatMessage[];
  messageInput: string;
  onMessageInputChange: (value: string) => void;
  onSendMessage: (text?: string) => void;
  onCommit: (command: ReceiptReviewCommand) => Promise<boolean>;
  onUndo: () => void;
  onRegister: () => void;
  onCloseToEntry: () => void;
  hasAssistantChange: boolean;
  showRegistrationConfirmation: boolean;
  chatMinimized: boolean;
  onToggleChatMinimized: () => void;
  historyOpen: boolean;
  onToggleHistoryOpen: () => void;
  assistantBusy: boolean;
  isReady: boolean;
  isRegistered: boolean;
  error: string | null;
  imageDataUrl?: string | null;
};

/** Replicates Suzumemo ReviewDialog inside the isolated Lab with a sticky bottom AssistantPanel. */
export function AssistedReviewDialog({
  draft,
  question,
  assistantChanges,
  recentEvents,
  messages,
  messageInput,
  onMessageInputChange,
  onSendMessage,
  onCommit,
  onUndo,
  onRegister,
  onCloseToEntry,
  hasAssistantChange,
  showRegistrationConfirmation,
  chatMinimized,
  onToggleChatMinimized,
  historyOpen,
  onToggleHistoryOpen,
  assistantBusy,
  isReady,
  isRegistered,
  error,
  imageDataUrl,
}: AssistedReviewDialogProps) {
  const theme = useTheme();
  const small = useMediaQuery(theme.breakpoints.down("sm"));
  const [documentOpen, setDocumentOpen] = useState(draft.documentType === "unknown");
  const [invalidFields, setInvalidFields] = useState<Record<string, boolean>>({});
  const hasInvalidInput = Object.values(invalidFields).some(Boolean);

  const handleValidationChange = useCallback((fieldKey: string, invalid: boolean) => {
    setInvalidFields((prev) => {
      if (Boolean(prev[fieldKey]) === invalid) return prev;
      if (!invalid) {
        const next = { ...prev };
        delete next[fieldKey];
        return next;
      }
      return { ...prev, [fieldKey]: true };
    });
  }, []);

  const validateIntegerAmount = (val: string) => {
    if (val === "") return undefined;
    if (!/^-?\d+$/.test(val.trim())) return "整数（円）で入力してください。";
    const num = Number(val.trim());
    if (!Number.isSafeInteger(num)) return "有効な整数（円）で入力してください。";
    return undefined;
  };

  const itemsSum = draft.items.reduce((sum, item) => sum + item.amountYen, 0);
  const amountDiff = draft.amountYen === undefined ? null : draft.amountYen - itemsSum;
  const assistantHeaderFields = assistantChanges
    .filter((change) => change.command.type === "set_header")
    .map((change) => (change.command.type === "set_header" ? change.command.field : ""));

  const handleAddItem = () => {
    const nextItem: ReceiptReviewItem = {
      id: `item-${crypto.randomUUID().slice(0, 8)}`,
      itemName: "新しい明細",
      amountYen: 0,
      categoryId: draft.categoryId ?? "food",
      lineType: "item",
    };
    void onCommit({ type: "add_item", item: nextItem });
  };

  return (
    <Dialog
      open
      fullWidth
      fullScreen={small}
      maxWidth="lg"
      slotProps={{
        paper: {
          sx: {
            overscrollBehavior: "contain",
            height: { xs: "100dvh", sm: "min(920px, 94dvh)" },
            display: "flex",
            flexDirection: "column",
          },
        },
      }}
    >
      <DialogTitle sx={{ pb: 1, display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
        <Box component="span" sx={{ fontWeight: 700, flexGrow: 1 }}>
          下書き確認
        </Box>
        <Chip size="small" label="架空データのみ" variant="outlined" />
        <Chip
          size="small"
          data-testid="review-status"
          color={isRegistered ? "success" : isReady ? "success" : "warning"}
          label={isRegistered ? "登録済み" : isReady ? "確認できる状態" : "確認中"}
        />
        <IconButton
          aria-label="架空レシート選択へ戻る"
          size="small"
          onClick={onCloseToEntry}
          sx={{ mr: -1 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ p: { xs: 2, sm: 3 }, flex: 1, overflowY: "auto" }}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "minmax(0, 1fr)",
              md: "minmax(220px, 0.7fr) minmax(0, 1.3fr)",
            },
            gap: 3,
            alignItems: "start",
          }}
        >
          <ReceiptImagePreview draft={draft} imageDataUrl={imageDataUrl} variant="aside" />

          <Stack spacing={2.5} sx={{ minWidth: 0 }} data-testid="receipt-review-form">
            <ReceiptImagePreview draft={draft} imageDataUrl={imageDataUrl} variant="collapsible" />

            <Typography variant="caption" color="text.secondary">
              入力欄を抜けると変更が試作下書きへ保存されます（通常データには保存されません）。
            </Typography>

            {/* 基本情報セクション (ReviewDialogBasicsSection 相当) */}
            <Box component="section" aria-label="レシートの基本情報">
              <EditableTextField
                fieldKey="header:shopName"
                label="店名・内容"
                variant="standard"
                largeHeading
                value={draft.shopName ?? ""}
                highlighted={
                  question?.field === "shopName" || assistantHeaderFields.includes("shopName")
                }
                disabled={isRegistered}
                error={!draft.shopName?.trim()}
                helperText={
                  !draft.shopName?.trim() ? "店名または内容を入力してください。" : undefined
                }
                onValidationChange={handleValidationChange}
                onCommit={(val) =>
                  onCommit({
                    type: "set_header",
                    field: "shopName",
                    value: val.trim() || undefined,
                  })
                }
              />

              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mt: 1.5 }}>
                <EditableTextField
                  fieldKey="header:date"
                  label="支出日（レシート記載日）"
                  variant="standard"
                  type="date"
                  value={draft.date ?? ""}
                  highlighted={question?.field === "date" || assistantHeaderFields.includes("date")}
                  disabled={isRegistered}
                  onValidationChange={handleValidationChange}
                  onCommit={(val) =>
                    onCommit({ type: "set_header", field: "date", value: val || undefined })
                  }
                />
                <EditableTextField
                  fieldKey="header:amountYen"
                  label="合計金額"
                  variant="standard"
                  type="number"
                  inputMode="numeric"
                  inputTestId="review-total-input"
                  value={draft.amountYen === undefined ? "" : String(draft.amountYen)}
                  highlighted={
                    question?.field === "amountYen" || assistantHeaderFields.includes("amountYen")
                  }
                  disabled={isRegistered}
                  validate={validateIntegerAmount}
                  onValidationChange={handleValidationChange}
                  onCommit={(val) => {
                    const num = val === "" ? undefined : Number(val);
                    if (num !== undefined && !Number.isInteger(num)) return Promise.resolve(false);
                    return onCommit({ type: "set_header", field: "amountYen", value: num });
                  }}
                />
                <TextField
                  variant="standard"
                  size="small"
                  fullWidth
                  select
                  label="レシート全体のカテゴリ"
                  value={draft.categoryId ?? ""}
                  disabled={isRegistered}
                  slotProps={{
                    select: { native: true },
                    inputLabel: { shrink: true },
                    htmlInput: { "data-testid": "review-header-category" },
                  }}
                  onChange={(event) => {
                    void onCommit({
                      type: "set_header",
                      field: "categoryId",
                      value: event.target.value || undefined,
                    });
                  }}
                >
                  <option value="">未選択</option>
                  {CATEGORIES.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.label}
                    </option>
                  ))}
                </TextField>
              </Stack>

              <Box component="details" open={documentOpen} sx={{ mt: 1 }}>
                <Typography
                  component="summary"
                  variant="body2"
                  sx={{ color: "text.secondary", cursor: "pointer" }}
                  onClick={(event) => {
                    event.preventDefault();
                    setDocumentOpen((open) => !open);
                  }}
                >
                  書類種別：{DOCUMENT_TYPE_LABELS[draft.documentType]}
                </Typography>
                <TextField
                  select
                  size="small"
                  fullWidth
                  label="書類種別"
                  value={draft.documentType}
                  disabled={isRegistered}
                  sx={{ mt: 1 }}
                  slotProps={{
                    select: { native: true },
                    inputLabel: { shrink: true },
                    htmlInput: { "data-testid": "review-document-type" },
                  }}
                  onChange={(event) => {
                    void onCommit({
                      type: "set_header",
                      field: "documentType",
                      value: event.target.value,
                    });
                  }}
                >
                  <option value="receipt">レシート</option>
                  <option value="convenience_payment">コンビニ払い・払込票</option>
                  <option value="unknown">未判定</option>
                </TextField>
              </Box>
            </Box>

            {/* 確認状態・金額チェックセクション (ReviewCheckChips / ReviewStatusBanner 相当) */}
            <Paper variant="outlined" sx={{ p: 1.5, bgcolor: "background.default" }}>
              <Stack spacing={1}>
                <Stack
                  direction="row"
                  spacing={1}
                  useFlexGap
                  sx={{ flexWrap: "wrap", alignItems: "center" }}
                >
                  <Chip
                    size="small"
                    color={amountDiff === 0 ? "success" : "warning"}
                    label={
                      amountDiff === 0
                        ? `金額一致（${yen(itemsSum)}）`
                        : `明細合計 ${yen(itemsSum)} / 合計 ${yen(draft.amountYen)}（差額 ${yen(Math.abs(amountDiff ?? 0))}）`
                    }
                  />
                  {draft.reviewReasons.map((reason) => (
                    <Chip
                      key={reason}
                      size="small"
                      variant="outlined"
                      color="warning"
                      label={reasonLabel(reason)}
                    />
                  ))}
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  支払額: <strong data-testid="review-total">{yen(draft.amountYen)}</strong> ·
                  revision {draft.revision}
                </Typography>
              </Stack>
            </Paper>

            {/* 明細セクション (ReviewDialogItemsSection 相当) */}
            <Box component="section" aria-label="明細一覧">
              <Stack
                direction="row"
                sx={{ alignItems: "center", justifyContent: "space-between", mb: 1 }}
              >
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  明細（{draft.items.length}点）
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<AddIcon fontSize="small" />}
                  data-testid="review-add-item"
                  disabled={isRegistered}
                  onClick={handleAddItem}
                >
                  明細を追加
                </Button>
              </Stack>

              <Stack spacing={1.5}>
                {draft.items.map((item, index) => {
                  const isQuestionItem = question?.itemId === item.id;
                  const changedItemFields = assistantChanges
                    .filter(
                      (change) =>
                        change.command.type === "set_item" && change.command.itemId === item.id,
                    )
                    .map((change) =>
                      change.command.type === "set_item" ? change.command.field : "",
                    );
                  const isHighlighted = isQuestionItem || changedItemFields.length > 0;

                  return (
                    <Paper
                      key={item.id}
                      variant="outlined"
                      data-testid={`review-item-${item.id}`}
                      sx={{
                        p: 1.5,
                        borderColor: isHighlighted ? "primary.main" : "divider",
                        borderWidth: isHighlighted ? 2 : 1,
                        bgcolor: isHighlighted ? "action.hover" : "background.paper",
                      }}
                    >
                      <Stack spacing={1.25}>
                        <Stack
                          direction="row"
                          sx={{ alignItems: "center", justifyContent: "space-between" }}
                        >
                          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                              明細 {index + 1}
                            </Typography>
                            {isQuestionItem && (
                              <Chip size="small" color="primary" label="AIが確認中" />
                            )}
                            {changedItemFields.length > 0 && (
                              <Chip
                                size="small"
                                color="secondary"
                                variant="outlined"
                                label="AIが更新"
                              />
                            )}
                          </Stack>
                          <IconButton
                            size="small"
                            aria-label={`${item.itemName}を削除`}
                            data-testid={`review-remove-item-${item.id}`}
                            disabled={isRegistered || draft.items.length <= 1}
                            onClick={() => void onCommit({ type: "remove_item", itemId: item.id })}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Stack>

                        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25}>
                          <EditableTextField
                            fieldKey={`item:${item.id}:itemName`}
                            label="商品名"
                            value={item.itemName}
                            highlighted={changedItemFields.includes("itemName")}
                            disabled={isRegistered}
                            onValidationChange={handleValidationChange}
                            onCommit={(val) =>
                              onCommit({
                                type: "set_item",
                                itemId: item.id,
                                field: "itemName",
                                value: val,
                              })
                            }
                          />
                          <EditableTextField
                            fieldKey={`item:${item.id}:amountYen`}
                            label="金額"
                            type="number"
                            inputMode="numeric"
                            value={String(item.amountYen)}
                            highlighted={changedItemFields.includes("amountYen")}
                            disabled={isRegistered}
                            validate={(val) =>
                              val === "" ? "金額を入力してください。" : validateIntegerAmount(val)
                            }
                            onValidationChange={handleValidationChange}
                            onCommit={(val) => {
                              const num = Number(val);
                              if (!Number.isInteger(num)) return Promise.resolve(false);
                              return onCommit({
                                type: "set_item",
                                itemId: item.id,
                                field: "amountYen",
                                value: num,
                              });
                            }}
                          />
                        </Stack>

                        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25}>
                          <TextField
                            select
                            size="small"
                            fullWidth
                            label="カテゴリ"
                            value={item.categoryId ?? ""}
                            disabled={isRegistered}
                            error={!item.categoryId}
                            slotProps={{
                              select: { native: true },
                              inputLabel: { shrink: true },
                              htmlInput: { "data-testid": `review-category-${item.id}` },
                            }}
                            onChange={(event) => {
                              void onCommit({
                                type: "set_item",
                                itemId: item.id,
                                field: "categoryId",
                                value: event.target.value || undefined,
                              });
                            }}
                          >
                            <option value="">未選択</option>
                            {CATEGORIES.map((category) => (
                              <option key={category.id} value={category.id}>
                                {category.label}
                              </option>
                            ))}
                          </TextField>

                          <EditableTextField
                            fieldKey={`item:${item.id}:memo`}
                            label="メモ"
                            value={item.memo ?? ""}
                            inputTestId={`review-memo-${item.id}`}
                            highlighted={changedItemFields.includes("memo")}
                            disabled={isRegistered}
                            onValidationChange={handleValidationChange}
                            onCommit={(val) =>
                              onCommit({
                                type: "set_item",
                                itemId: item.id,
                                field: "memo",
                                value: val.trim() || undefined,
                              })
                            }
                          />
                        </Stack>

                        {/* 税・区分詳細 */}
                        <Box component="details">
                          <Typography
                            component="summary"
                            variant="caption"
                            color="text.secondary"
                            sx={{ cursor: "pointer" }}
                          >
                            税・区分設定（税率:{" "}
                            {item.taxRatePercent == null ? "未設定" : `${item.taxRatePercent}%`} /{" "}
                            {item.amountBasis === "tax_included"
                              ? "税込"
                              : item.amountBasis === "tax_excluded"
                                ? "税抜"
                                : "未確定"}
                            ）
                          </Typography>
                          <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mt: 1 }}>
                            <TextField
                              select
                              size="small"
                              fullWidth
                              label="税率"
                              value={item.taxRatePercent == null ? "" : String(item.taxRatePercent)}
                              disabled={isRegistered}
                              slotProps={{
                                select: { native: true },
                                inputLabel: { shrink: true },
                              }}
                              onChange={(event) => {
                                const raw = event.target.value;
                                void onCommit({
                                  type: "set_item",
                                  itemId: item.id,
                                  field: "taxRatePercent",
                                  value: raw === "" ? null : Number(raw),
                                });
                              }}
                            >
                              <option value="">未設定</option>
                              <option value="10">10%</option>
                              <option value="8">8%（軽減）</option>
                              <option value="0">0%（非課税）</option>
                            </TextField>

                            <TextField
                              select
                              size="small"
                              fullWidth
                              label="税込／税抜"
                              value={item.amountBasis ?? "unknown"}
                              disabled={isRegistered}
                              slotProps={{
                                select: { native: true },
                                inputLabel: { shrink: true },
                              }}
                              onChange={(event) => {
                                void onCommit({
                                  type: "set_item",
                                  itemId: item.id,
                                  field: "amountBasis",
                                  value: event.target.value,
                                });
                              }}
                            >
                              <option value="unknown">未確定</option>
                              <option value="tax_included">税込</option>
                              <option value="tax_excluded">税抜</option>
                            </TextField>

                            <TextField
                              select
                              size="small"
                              fullWidth
                              label="行種別"
                              value={item.lineType ?? "item"}
                              disabled={isRegistered}
                              slotProps={{
                                select: { native: true },
                                inputLabel: { shrink: true },
                              }}
                              onChange={(event) => {
                                void onCommit({
                                  type: "set_item",
                                  itemId: item.id,
                                  field: "lineType",
                                  value: event.target.value,
                                });
                              }}
                            >
                              <option value="item">商品</option>
                              <option value="discount">値引き</option>
                              <option value="promotion_adjustment">キャンペーン調整</option>
                            </TextField>
                          </Stack>
                        </Box>
                      </Stack>
                    </Paper>
                  );
                })}
              </Stack>
            </Box>

            {/* 最終確認カード (RegistrationConfirmation) */}
            {showRegistrationConfirmation && (
              <Paper
                variant="outlined"
                data-testid="review-registration-confirmation"
                sx={{
                  p: 2,
                  borderColor: "success.main",
                  borderWidth: 2,
                  bgcolor: "background.default",
                }}
              >
                <Stack spacing={1}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                    試作登録の最終確認（rev.{draft.revision}）
                  </Typography>
                  <Typography variant="body2">
                    店名・内容: <strong>{draft.shopName}</strong> / 支出日:{" "}
                    <strong>{draft.date}</strong> / 合計金額:{" "}
                    <strong>{yen(draft.amountYen)}</strong>
                  </Typography>
                  <Stack spacing={0.25}>
                    {draft.items.map((item) => (
                      <Typography key={item.id} variant="caption">
                        ・{item.itemName}（{yen(item.amountYen)} / {categoryLabel(item.categoryId)}
                        {item.memo ? ` / メモ: ${item.memo}` : ""}）
                      </Typography>
                    ))}
                  </Stack>
                  <Box sx={{ pt: 0.5 }}>
                    <Button
                      variant="contained"
                      color="success"
                      data-testid="review-confirm-registration"
                      disabled={assistantBusy || isRegistered || hasInvalidInput}
                      onClick={onRegister}
                    >
                      この内容でLab内に試作登録する
                    </Button>
                  </Box>
                </Stack>
              </Paper>
            )}

            {isRegistered && (
              <Alert severity="success" role="status">
                このレシートはLab内で試作登録されました。家計簿の通常データには保存されません。
              </Alert>
            )}
          </Stack>
        </Box>
      </DialogContent>

      {/* 下部固定 AIアシスタントパネル */}
      <AssistantPanel
        draft={draft}
        question={question}
        assistantChanges={assistantChanges}
        recentEvents={recentEvents}
        messages={messages}
        messageInput={messageInput}
        onMessageInputChange={onMessageInputChange}
        onSendMessage={onSendMessage}
        onConfirmMultipleCategories={() =>
          void onCommit({ type: "set_header", field: "multiCategoryConfirmed", value: true })
        }
        minimized={chatMinimized}
        onToggleMinimize={onToggleChatMinimized}
        historyOpen={historyOpen}
        onToggleHistory={onToggleHistoryOpen}
        assistantBusy={assistantBusy}
        isReady={isReady}
        isRegistered={isRegistered}
      />

      {/* フッター操作 (ReviewDialogActions 相当) */}
      <Box
        sx={{
          borderTop: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
          px: { xs: 2, sm: 3 },
          pt: 1,
          pb: "calc(env(safe-area-inset-bottom) + 8px)",
        }}
      >
        {error && (
          <Alert severity="error" role="alert" sx={{ mb: 1 }}>
            {error}
          </Alert>
        )}
        <DialogActions sx={{ px: 0, py: 0.5, gap: 1, flexWrap: "wrap" }}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<UndoIcon fontSize="small" />}
            data-testid="review-undo"
            disabled={!hasAssistantChange || assistantBusy || isRegistered}
            onClick={onUndo}
          >
            直前のAI変更を取り消す
          </Button>
          <Box sx={{ flexGrow: 1 }} />
          <Button
            variant="contained"
            data-testid="review-register"
            disabled={!isReady || assistantBusy || isRegistered || hasInvalidInput}
            onClick={onRegister}
          >
            {isRegistered ? "試作登録済み" : "この内容で登録する"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
