import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Collapse,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import HistoryIcon from "@mui/icons-material/History";
import SendIcon from "@mui/icons-material/Send";
import type { ReceiptReviewChange, ReceiptReviewDraft, ReceiptReviewQuestion } from "../../shared";
import { describeChange, questionText, quickRepliesFor } from "./labHelpers";

export type AssistantChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
};

export type ReviewHistoryEvent = {
  revision: number;
  operationId: string;
  source: "user" | "assistant" | "system";
  changes: ReceiptReviewChange[];
};

type AssistantPanelProps = {
  draft: ReceiptReviewDraft;
  question: ReceiptReviewQuestion | null;
  assistantChanges: ReceiptReviewChange[];
  recentEvents: ReviewHistoryEvent[];
  messages: AssistantChatMessage[];
  messageInput: string;
  onMessageInputChange: (value: string) => void;
  onSendMessage: (text?: string) => void;
  onConfirmMultipleCategories: () => void;
  minimized: boolean;
  onToggleMinimize: () => void;
  historyOpen: boolean;
  onToggleHistory: () => void;
  assistantBusy: boolean;
  isReady: boolean;
  isRegistered: boolean;
};

/** Sticky bottom assistant panel inside AssistedReviewDialog (Issue #1995 A6 & Section 4). */
export function AssistantPanel({
  draft,
  question,
  assistantChanges,
  recentEvents,
  messages,
  messageInput,
  onMessageInputChange,
  onSendMessage,
  onConfirmMultipleCategories,
  minimized,
  onToggleMinimize,
  historyOpen,
  onToggleHistory,
  assistantBusy,
  isReady,
  isRegistered,
}: AssistantPanelProps) {
  const unresolvedCount = draft.reviewReasons.length;
  const quickReplies = quickRepliesFor(draft, question);

  return (
    <Box
      component="section"
      data-testid="review-chat-panel"
      aria-label="AIアシスタントパネル"
      className={minimized ? "is-minimized" : undefined}
      sx={{
        borderTop: "1px solid",
        borderColor: "divider",
        bgcolor: "background.default",
        px: { xs: 1.5, sm: 3 },
        py: 1.25,
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: "center", justifyContent: "space-between", minWidth: 0 }}
      >
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
          <Avatar
            sx={{
              width: 28,
              height: 28,
              fontSize: "0.8rem",
              bgcolor: "primary.main",
              color: "primary.contrastText",
              fontWeight: 700,
            }}
          >
            鈴
          </Avatar>
          <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700 }}>
            AIアシスタント
          </Typography>
          <Chip
            size="small"
            color={unresolvedCount === 0 ? "success" : "warning"}
            variant="outlined"
            label={
              isRegistered
                ? "試作登録済み"
                : unresolvedCount === 0
                  ? "確認完了"
                  : `未解決 ${unresolvedCount}件`
            }
          />
          {assistantBusy && (
            <Typography
              variant="caption"
              color="primary.main"
              data-testid="review-assistant-thinking"
              sx={{ fontWeight: 600 }}
            >
              返事を考えています…
            </Typography>
          )}
        </Stack>

        <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
          {!minimized && (
            <Button
              size="small"
              variant="text"
              startIcon={<HistoryIcon fontSize="small" />}
              data-testid="review-history-toggle"
              aria-expanded={historyOpen}
              onClick={onToggleHistory}
            >
              変更履歴{recentEvents.length > 0 ? `(${recentEvents.length})` : ""}
            </Button>
          )}
          <IconButton
            size="small"
            data-testid="review-chat-toggle"
            aria-label={minimized ? "AIパネルを展開" : "AIパネルを最小化"}
            aria-expanded={!minimized}
            onClick={onToggleMinimize}
          >
            {minimized ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          </IconButton>
        </Stack>
      </Stack>

      <Collapse in={!minimized} unmountOnExit={false}>
        <Stack spacing={1} sx={{ mt: 1 }}>
          {question && !isRegistered && (
            <Paper
              variant="outlined"
              data-testid="review-question"
              sx={{
                p: 1.25,
                bgcolor: "background.paper",
                borderColor: "primary.light",
              }}
            >
              <Stack spacing={0.75}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {questionText(draft, question)}
                </Typography>
                {question.reason === "multiple_categories" && (
                  <Box>
                    <Button
                      size="small"
                      variant="outlined"
                      data-testid="review-confirm-multiple-categories"
                      disabled={assistantBusy}
                      onClick={onConfirmMultipleCategories}
                    >
                      複数カテゴリで登録することを承認する
                    </Button>
                  </Box>
                )}
                {quickReplies.length > 0 && (
                  <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap" }}>
                    {quickReplies.map((reply) => (
                      <Chip
                        key={reply}
                        label={reply}
                        size="small"
                        variant="outlined"
                        clickable
                        disabled={assistantBusy}
                        onClick={() => onSendMessage(reply)}
                      />
                    ))}
                  </Stack>
                )}
              </Stack>
            </Paper>
          )}

          {isReady && !isRegistered && (
            <Alert severity="success" data-testid="review-ready-note" sx={{ py: 0.25 }}>
              すべての確認が終わりました。内容を確認して「この内容で登録する」を押すか、「登録して」と送って最終確認へ進めます。
            </Alert>
          )}

          {assistantChanges.length > 0 && (
            <Paper
              variant="outlined"
              data-testid="review-applied-changes"
              sx={{ p: 1, bgcolor: "background.paper" }}
            >
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                直前のAI変更
              </Typography>
              <Stack spacing={0.25} sx={{ mt: 0.25 }}>
                {assistantChanges.map((change, index) => (
                  <Typography key={index} variant="caption" color="text.primary">
                    ・{describeChange(change, draft)}
                  </Typography>
                ))}
              </Stack>
            </Paper>
          )}

          {historyOpen && (
            <Paper
              variant="outlined"
              data-testid="review-history"
              sx={{
                p: 1,
                maxHeight: 140,
                overflowY: "auto",
                bgcolor: "background.paper",
              }}
            >
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                変更履歴
              </Typography>
              {recentEvents.length === 0 ? (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: "block", mt: 0.5 }}
                >
                  まだ変更履歴はありません。
                </Typography>
              ) : (
                <Stack spacing={0.5} sx={{ mt: 0.5 }}>
                  {[...recentEvents].reverse().map((event) => (
                    <Box key={`${event.revision}-${event.operationId}`}>
                      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                        rev.{event.revision}（
                        {event.source === "assistant"
                          ? "AI"
                          : event.source === "user"
                            ? "手動"
                            : "システム"}
                        ）
                      </Typography>
                      {event.changes.map((change, idx) => (
                        <Typography key={idx} variant="caption" sx={{ display: "block", pl: 1 }}>
                          {describeChange(change, draft)}
                        </Typography>
                      ))}
                    </Box>
                  ))}
                </Stack>
              )}
            </Paper>
          )}

          <Box
            data-testid="review-chat-history"
            aria-live="polite"
            sx={{
              maxHeight: messages.length > 0 ? 130 : 0,
              overflowY: "auto",
              display: messages.length > 0 ? "flex" : "none",
              flexDirection: "column",
              gap: 0.75,
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 1,
              p: 1,
              bgcolor: "background.paper",
            }}
          >
            {messages.map((entry) => (
              <Box
                key={entry.id}
                component="article"
                className={`message ${entry.role}`}
                sx={{
                  alignSelf: entry.role === "user" ? "flex-end" : "flex-start",
                  bgcolor: entry.role === "user" ? "primary.main" : "action.hover",
                  color: entry.role === "user" ? "primary.contrastText" : "text.primary",
                  px: 1.25,
                  py: 0.5,
                  borderRadius: 1.5,
                  maxWidth: "88%",
                }}
              >
                <Typography variant="caption" sx={{ whiteSpace: "pre-wrap" }}>
                  {entry.text}
                </Typography>
              </Box>
            ))}
          </Box>

          <Stack
            component="form"
            direction="row"
            spacing={1}
            sx={{ alignItems: "flex-end" }}
            onSubmit={(event) => {
              event.preventDefault();
              onSendMessage();
            }}
          >
            <TextField
              size="small"
              fullWidth
              placeholder={
                isRegistered
                  ? "試作登録済みです"
                  : "回答や修正したい内容を入力（例: 洗剤は日用品にして）"
              }
              value={messageInput}
              disabled={isRegistered}
              slotProps={{
                htmlInput: {
                  "data-testid": "review-chat-input",
                  "aria-label": "AIへのメッセージ",
                },
              }}
              onChange={(event) => onMessageInputChange(event.target.value)}
            />
            <Button
              type="submit"
              variant="contained"
              size="small"
              endIcon={<SendIcon fontSize="small" />}
              data-testid="review-send"
              disabled={!messageInput.trim() || assistantBusy || isRegistered}
              sx={{ flexShrink: 0 }}
            >
              送信
            </Button>
          </Stack>
        </Stack>
      </Collapse>
    </Box>
  );
}
