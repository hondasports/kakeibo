import { useRef, useState, type FormEvent } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, Chip, IconButton, Stack, TextField, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import { useAction } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../../../convex/_generated/api";
import {
  applyChatTurn,
  LAB_CONTEXT_LIMIT,
  LAB_MESSAGE_LIMIT,
  registrationIssue,
  type LabReceipt,
  type LabTurn,
} from "../../../../lib/domain/receiptChatLab/model";
import { resizeImageFileToDataUrl } from "../../../utils/imageDataUrl";
import { designTokens } from "../../../designTokens";
import { ReceiptChatTranscript, yenLabel, type ChatMessage } from "../ReceiptChatTranscript";
import { receiptChatLabMode } from "../availability";
import sampleReceiptImage from "../sample-receipt.svg";
import { respondToSample, sampleEditMessage, sampleReceipt, sampleReviewMessage } from "../sample";

const sampleGreeting: ChatMessage = {
  role: "assistant",
  text: "サンプルのレシートと例文で会話から登録までを試せます。登録結果はこの画面を開いている間だけ残ります。",
};

const greeting: ChatMessage = {
  role: "assistant",
  text: "架空のレシートを送ってください。読み取れた内容をここで一緒に確認します。\n画像と会話はOpenAIへ送信されます。登録結果はこの画面を開いている間だけ残ります。",
};

type ChatInput = {
  message: string;
  context: { role: "user" | "assistant"; text: string }[];
  items: Pick<LabReceipt["items"][number], "name" | "amountYen" | "category" | "memo">[];
};

export function ReceiptChatPage() {
  return receiptChatLabMode === "sample" ? <ReceiptChatSample /> : <LiveReceiptChat />;
}

export function ReceiptChatSample() {
  return <ReceiptChat sample respond={respondToSample} />;
}

function LiveReceiptChat() {
  const readImage = useAction(api.receiptChatLab.chat.readImage);
  const respond = useAction(api.receiptChatLab.chat.respond);
  return <ReceiptChat readImage={readImage} respond={respond} />;
}

type ReceiptChatProps = {
  respond: (args: ChatInput) => Promise<LabTurn>;
} & (
  | { sample: true; readImage?: never }
  | { sample?: false; readImage: (args: { imageDataUrl: string }) => Promise<LabReceipt> }
);

export function ReceiptChat({ readImage, respond, sample }: ReceiptChatProps) {
  const initialMessage = sample ? sampleGreeting : greeting;
  const [messages, setMessages] = useState<ChatMessage[]>([initialMessage]);
  const [receipt, setReceipt] = useState<LabReceipt | null>(null);
  const [confirmation, setConfirmation] = useState<number | null>(null);
  const [registration, setRegistration] = useState<{
    messageIndex: number;
    receipt: LabReceipt;
  } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const lock = useRef(false);

  function restart() {
    setMessages([initialMessage]);
    setReceipt(null);
    setConfirmation(null);
    setRegistration(null);
    setFile(null);
    setText("");
    setError("");
  }

  function appendReceipt(nextReceipt: LabReceipt, image: string) {
    const amounts = nextReceipt.items
      .map((item) => `${item.name}が${yenLabel(item.amountYen)}`)
      .join("、");
    const proposal =
      nextReceipt.items.find((item) => item.category === "日用品") ??
      nextReceipt.items.find((item) => item.category);
    const summary = `${nextReceipt.shopName || "店名は読み取れませんでした。"}${nextReceipt.shopName ? "でのお買い物ですね。" : ""} 支払額は${yenLabel(nextReceipt.totalYen)}です。`;
    const question = proposal
      ? `${proposal.name}は${proposal.category}に入れてよさそうですか？`
      : "";
    const reply = [
      summary,
      amounts ? `${amounts}です。` : "明細を読み取れませんでした。",
      question ? `\n${question}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    setReceipt(nextReceipt);
    setMessages([
      ...messages,
      { role: "user", text: "レシート画像を添付しました。", image },
      {
        role: "assistant",
        text: reply,
        contextText: [question, summary].filter(Boolean).join("\n"),
      },
    ]);
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = text.trim();
    if (lock.current || registration || (!file && (!message || !receipt))) return;

    const previousConfirmation = confirmation;
    lock.current = true;
    setError("");
    setConfirmation(null);
    setPending(file ? "レシートを読み取っています…" : "返事を考えています…");
    try {
      if (file && readImage) {
        const imageDataUrl = await resizeImageFileToDataUrl(file);
        const nextReceipt = await readImage({ imageDataUrl });
        appendReceipt(nextReceipt, imageDataUrl);
        setFile(null);
        return;
      }

      if (!receipt) return;
      const result = applyChatTurn(
        receipt,
        await respond({
          message,
          context: messages
            .slice(1)
            .slice(-LAB_CONTEXT_LIMIT)
            .map(({ role, text, contextText }) => ({
              role,
              text: (contextText ?? text).slice(0, LAB_MESSAGE_LIMIT),
            })),
          items: receipt.items.map(({ name, amountYen, category, memo }) => ({
            name,
            amountYen,
            category,
            memo,
          })),
        }),
      );
      let reply: ChatMessage;
      switch (result.kind) {
        case "clarify":
          reply = { role: "assistant", text: result.message };
          break;
        case "update":
          setReceipt(result.receipt);
          reply = {
            role: "assistant",
            text: result.message,
            card: { kind: "draft", receipt: result.receipt },
          };
          break;
        case "review":
          setReceipt(result.receipt);
          setConfirmation(messages.length + 1);
          reply = {
            role: "assistant",
            text: "内容を確認して、登録ボタンを押してください。",
            card: { kind: "review", receipt: result.receipt },
          };
          break;
      }
      setMessages([...messages, { role: "user", text: message }, reply]);
      setText("");
    } catch (caught) {
      setConfirmation(previousConfirmation);
      setError(
        caught instanceof ConvexError && typeof caught.data === "string"
          ? caught.data
          : "送信できませんでした。画像または通信状況を確認して、もう一度お試しください。",
      );
    } finally {
      lock.current = false;
      setPending(null);
    }
  }

  function confirm() {
    if (
      lock.current ||
      registration ||
      confirmation === null ||
      !receipt ||
      registrationIssue(receipt)
    )
      return;
    setRegistration({ messageIndex: confirmation, receipt });
    setConfirmation(null);
    const totals = new Map<string, number>();
    for (const item of receipt.items) {
      if (item.category)
        totals.set(item.category, (totals.get(item.category) ?? 0) + item.amountYen);
    }
    const breakdown = [...totals]
      .map(([category, amount]) => `${category} ${yenLabel(amount)}`)
      .join(" ／ ");
    setMessages((history) => [
      ...history,
      {
        role: "assistant",
        text: `試作チャットでレシート1枚・${yenLabel(receipt.totalYen)}の登録が完了しました。\n${breakdown}`,
      },
    ]);
  }

  return (
    <Box component="main" sx={{ minHeight: "100dvh", bgcolor: designTokens.color.surface.sunken }}>
      <Stack
        sx={{
          width: "100%",
          maxWidth: 480,
          mx: "auto",
          height: "100dvh",
          bgcolor: designTokens.color.surface.canvas,
          borderInline: { sm: "1px solid" },
          borderColor: { sm: "divider" },
        }}
      >
        <Stack
          component="header"
          direction="row"
          spacing={0.75}
          sx={{
            alignItems: "center",
            px: 1,
            py: 1,
            borderBottom: "1px solid",
            borderColor: "divider",
          }}
        >
          <IconButton
            component={RouterLink}
            to="/settings"
            aria-label="設定に戻る"
            sx={{ width: 44, height: 44 }}
          >
            <ChevronLeftIcon />
          </IconButton>
          <Box component="img" src="/suzumemo-app-icon.svg" alt="" sx={{ width: 28, height: 28 }} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="h1" variant="subtitle1" sx={{ fontWeight: 700 }}>
              AIレシートチャット
            </Typography>
            <Typography variant="caption" sx={{ display: "block", color: "text.secondary" }}>
              {sample ? "Preview用サンプル" : "試作用ワークスペース"}
            </Typography>
          </Box>
          <Chip
            label="試作"
            size="small"
            sx={{ bgcolor: "primary.light", color: "primary.dark" }}
          />
        </Stack>
        <ReceiptChatTranscript
          messages={messages}
          pending={pending}
          confirmation={confirmation}
          registered={registration?.messageIndex ?? null}
          onConfirm={confirm}
          emptyAction={
            !file && !receipt && !pending ? (
              <Button
                variant="outlined"
                startIcon={<AddIcon />}
                onClick={() => {
                  if (sample) appendReceipt(sampleReceipt, sampleReceiptImage);
                  else picker.current?.click();
                }}
                sx={{ minHeight: 44 }}
              >
                {sample ? "サンプルのレシートを送る" : "レシート画像を添付"}
              </Button>
            ) : undefined
          }
        />
        <Stack
          component="form"
          onSubmit={send}
          spacing={0.75}
          sx={{
            px: 1.25,
            pt: 1,
            pb: "max(8px, env(safe-area-inset-bottom))",
            borderTop: "1px solid",
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          {error && <Alert severity="error">{error}</Alert>}
          {file && (
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Typography variant="body2" sx={{ flex: 1, overflowWrap: "anywhere" }}>
                {file.name}
              </Typography>
              <Button disabled={Boolean(pending)} onClick={() => setFile(null)}>
                添付を外す
              </Button>
            </Stack>
          )}
          <Stack direction="row" spacing={0.75} sx={{ alignItems: "flex-end" }}>
            {!sample && (
              <>
                <input
                  ref={picker}
                  type="file"
                  hidden
                  aria-label="レシート画像"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(event) => {
                    if (event.target.files?.length === 1 && !receipt && !lock.current) {
                      setFile(event.target.files[0]);
                      setError("");
                    }
                    event.target.value = "";
                  }}
                />
                <IconButton
                  aria-label="画像を選ぶ"
                  disabled={Boolean(receipt || pending)}
                  onClick={() => picker.current?.click()}
                  sx={{
                    width: 44,
                    height: 44,
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: designTokens.radius.md,
                  }}
                >
                  <AddIcon />
                </IconButton>
              </>
            )}
            <TextField
              fullWidth
              size="small"
              multiline
              maxRows={3}
              value={text}
              disabled={!receipt || Boolean(registration || pending)}
              onChange={(event) => setText(event.target.value)}
              placeholder={file ? "画像を送信できます" : "メッセージを入力"}
              slotProps={{
                htmlInput: { "aria-label": "メッセージ", maxLength: LAB_MESSAGE_LIMIT },
              }}
              sx={{ "& .MuiInputBase-root": { minHeight: 44 } }}
            />
            <Button
              type="submit"
              aria-label={file ? "画像を送信" : "メッセージを送信"}
              variant="contained"
              disabled={Boolean(pending || registration || (!file && (!receipt || !text.trim())))}
              sx={{ minWidth: 44, height: 44, px: 0 }}
            >
              <ArrowUpwardIcon />
            </Button>
          </Stack>
          {sample && receipt && !registration && confirmation === null && (
            <Button
              size="small"
              disabled={Boolean(pending)}
              onClick={() =>
                setText(registrationIssue(receipt) ? sampleEditMessage : sampleReviewMessage)
              }
              sx={{ alignSelf: "flex-start", minHeight: 44 }}
            >
              例文を入力
            </Button>
          )}
          {receipt && (
            <Button
              disabled={Boolean(pending)}
              onClick={restart}
              size="small"
              sx={{ alignSelf: "flex-start" }}
            >
              {registration || sample ? "最初から試す" : "レシートを添付し直す"}
            </Button>
          )}
        </Stack>
      </Stack>
    </Box>
  );
}
