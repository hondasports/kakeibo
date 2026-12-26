import { useLayoutEffect, useRef } from "react";
import { Box, Button, Chip, Divider, Paper, Stack, Typography } from "@mui/material";
import { designTokens } from "../../designTokens";
import type { LabReceipt } from "../../../lib/domain/receiptChatLab/model";

export type ChatMessage = {
  role: "user" | "assistant";
  text: string;
  /** AIへ渡す会話履歴用の文。明細一覧は別に渡すため、表示文から省いた短い文を入れる。 */
  contextText?: string;
  image?: string;
  card?: { kind: "draft" | "review"; receipt: LabReceipt };
};

export const yenLabel = (value: number | null) =>
  value === null ? "金額不明" : `${value.toLocaleString("ja-JP")}円`;

const bubbleStyle = {
  borderColor: "divider",
  borderRadius: designTokens.radius.md,
  overflowWrap: "anywhere",
  p: 1.25,
};

function ReceiptCard({
  kind,
  receipt,
  canConfirm,
  registered,
  onConfirm,
}: {
  kind: "draft" | "review";
  receipt: LabReceipt;
  canConfirm: boolean;
  registered: boolean;
  onConfirm: () => void;
}) {
  return (
    <Paper variant="outlined" sx={bubbleStyle}>
      <Stack
        direction="row"
        sx={{ alignItems: "baseline", justifyContent: "space-between", gap: 1 }}
      >
        <Typography component="h2" variant="subtitle2">
          {kind === "draft" ? "更新した下書き" : "登録内容"}
        </Typography>
        <Typography variant="h6" sx={{ fontVariantNumeric: "tabular-nums" }}>
          {yenLabel(receipt.totalYen)}
        </Typography>
      </Stack>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {[receipt.shopName || "店名不明", receipt.date].filter(Boolean).join(" · ")}
      </Typography>
      <Stack
        divider={<Divider />}
        sx={{ mt: 0.75, borderTop: "1px solid", borderColor: "divider" }}
      >
        {receipt.items.map((item, index) => (
          <Box key={index} sx={{ py: 0.75 }}>
            <Stack
              direction="row"
              sx={{ justifyContent: "space-between", alignItems: "baseline", gap: 1 }}
            >
              <Typography variant="body2">
                {item.name}{" "}
                <Typography component="span" variant="caption" sx={{ color: "text.secondary" }}>
                  {item.category ?? "未分類"}
                </Typography>
              </Typography>
              <Typography
                variant="body2"
                sx={{ flexShrink: 0, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}
              >
                {yenLabel(item.amountYen)}
              </Typography>
            </Stack>
            {item.memo && (
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                メモ　{item.memo}
              </Typography>
            )}
          </Box>
        ))}
      </Stack>
      {canConfirm && (
        <Button fullWidth onClick={onConfirm} variant="contained" sx={{ minHeight: 44, mt: 0.5 }}>
          この内容で登録
        </Button>
      )}
      {registered && <Chip color="secondary" label="登録済み" size="small" />}
    </Paper>
  );
}

export function ReceiptChatTranscript({
  messages,
  confirmation,
  registered,
  pending,
  onConfirm,
  emptyAction,
}: {
  messages: ChatMessage[];
  confirmation: number | null;
  registered: number | null;
  pending: string | null;
  onConfirm: () => void;
  emptyAction?: React.ReactNode;
}) {
  const log = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, pending]);

  return (
    <Box
      ref={log}
      role="log"
      aria-label="レシートチャットの会話"
      tabIndex={0}
      sx={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehaviorY: "contain", p: 1.5 }}
    >
      <Stack spacing={1.5}>
        {messages.map((message, index) => {
          const mine = message.role === "user";
          return (
            <Stack
              key={index}
              direction="row"
              spacing={0.75}
              sx={{ justifyContent: mine ? "flex-end" : "flex-start" }}
            >
              {!mine && (
                <Box
                  component="img"
                  src="/suzumemo-app-icon.svg"
                  alt=""
                  sx={{ width: 28, height: 28, flexShrink: 0 }}
                />
              )}
              <Stack
                spacing={0.5}
                sx={{
                  minWidth: 0,
                  maxWidth: mine ? "88%" : "calc(100% - 34px)",
                  alignItems: mine ? "flex-end" : "stretch",
                }}
              >
                <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary" }}>
                  {mine ? "あなた" : "Suzumemo AI"}
                </Typography>
                <Paper
                  variant="outlined"
                  sx={{
                    ...bubbleStyle,
                    bgcolor: mine ? designTokens.color.surface.sunken : "background.paper",
                  }}
                >
                  {message.image ? (
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                      <Box
                        component="img"
                        src={message.image}
                        alt="送信したレシート"
                        sx={{ width: 48, height: 52, objectFit: "contain" }}
                      />
                      <Box>
                        <Typography variant="subtitle2">レシート画像</Typography>
                        <Typography variant="caption">画像を1枚添付</Typography>
                      </Box>
                    </Stack>
                  ) : (
                    <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                      {message.text}
                    </Typography>
                  )}
                </Paper>
                {message.card && (
                  <ReceiptCard
                    {...message.card}
                    canConfirm={confirmation === index}
                    registered={registered === index}
                    onConfirm={onConfirm}
                  />
                )}
              </Stack>
            </Stack>
          );
        })}
        {emptyAction && <Box sx={{ pl: "34px" }}>{emptyAction}</Box>}
        {pending && (
          <Typography role="status" variant="body2" sx={{ pl: "34px" }}>
            {pending}
          </Typography>
        )}
      </Stack>
    </Box>
  );
}
