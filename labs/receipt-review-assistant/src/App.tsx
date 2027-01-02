import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAction, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import type { Id } from "../convex/_generated/dataModel";
import { api } from "../convex/_generated/api";
import {
  buildReceiptReviewQuestion,
  type ReceiptReviewChange,
  type ReceiptReviewCommand,
  type ReceiptReviewQuestion,
} from "../shared";
import {
  createReviewConversationCoordinator,
  type ReviewRequest,
} from "./reviewConversationCoordinator";
import { AssistedReviewDialog } from "./components/AssistedReviewDialog";
import { LabErrorBoundary } from "./components/LabErrorBoundary";
import {
  CAPABILITY_EXPIRES_KEY,
  CAPABILITY_KEY,
  FIXTURE_OPTIONS,
  SESSION_KEY,
  clearLabStorage,
  isRegistrationRequest,
  type LabFixtureId,
} from "./components/labHelpers";

type LocalRegistrationConfirmation = { text: string; revision: number };

const CAPABILITY_REFRESH_BUFFER_MS = 5 * 60 * 1000;

function readValidCapability(): string | null {
  const token = sessionStorage.getItem(CAPABILITY_KEY);
  if (!token) return null;
  const rawExpires = sessionStorage.getItem(CAPABILITY_EXPIRES_KEY);
  if (rawExpires) {
    const expiresAt = Number(rawExpires);
    if (!Number.isFinite(expiresAt) || Date.now() >= expiresAt - CAPABILITY_REFRESH_BUFFER_MS) {
      clearLabStorage();
      return null;
    }
  }
  return token;
}

function LabAppInner({ onHardReset }: { onHardReset: () => void }) {
  const [capability, setCapability] = useState<string | null>(() => readValidCapability());
  const [sessionId, setSessionId] = useState<Id<"labReviewSessions"> | null>(() =>
    readValidCapability()
      ? (sessionStorage.getItem(SESSION_KEY) as Id<"labReviewSessions"> | null)
      : null,
  );
  const [selectedFixture, setSelectedFixture] = useState<LabFixtureId>("categoryReview");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageFileName, setImageFileName] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [analyzingImage, setAnalyzingImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const labMode = import.meta.env.VITE_RECEIPT_REVIEW_LAB_MODE === "openai" ? "openai" : "stub";
  const [chatMinimized, setChatMinimized] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [localRegistrationConfirmation, setLocalRegistrationConfirmation] =
    useState<LocalRegistrationConfirmation | null>(null);
  const [assistantPending, setAssistantPending] = useState(false);
  const [applyingProposal, setApplyingProposal] = useState(false);
  const [registered, setRegistered] = useState(false);

  const createLocalCapability = useMutation(api.receiptReview.createLocalCapability);
  const createSession = useMutation(api.receiptReview.createSession);
  const commitManualChange = useMutation(api.receiptReview.commitManualChange);
  const undoAssistantChange = useMutation(api.receiptReview.undoAssistantChange);
  const applyProposal = useMutation(api.receiptReview.applyProposal);
  const confirmRegistration = useMutation(api.receiptReview.confirmRegistration);
  const sendMessage = useAction(api.assistant.sendMessage);
  const continueReview = useAction(api.assistant.continueReview);
  const analyzeReceiptImage = useAction(api.assistant.analyzeReceiptImage);

  const remoteSession = useQuery(
    api.receiptReview.getSession,
    capability && sessionId ? { capability, sessionId } : "skip",
  );
  const isReady =
    remoteSession?.session?.status === "ready" || remoteSession?.session?.status === "confirming";
  const isRegistered = registered || remoteSession?.session?.status === "registered";
  const messagePage = usePaginatedQuery(
    api.assistant.listMessages,
    capability && sessionId ? { capability, sessionId } : "skip",
    { initialNumItems: 30 },
  );

  const sessionRef = useRef(remoteSession);
  const liveRequestRevisions = useRef(new Map<string, number>());
  const latestLiveRequestId = useRef<string | null>(null);
  const appliedProposalIds = useRef(new Set<string>());
  const latestRevision = useRef(0);
  const commitQueue = useRef<Promise<boolean>>(Promise.resolve(true));
  const lastCommitOk = useRef(true);
  const imageReaderRef = useRef<FileReader | null>(null);
  const [conversation, setConversation] = useState<ReturnType<
    typeof createReviewConversationCoordinator
  > | null>(null);
  const assistantBusy = assistantPending || applyingProposal;

  const resetSessionTracking = () => {
    latestRevision.current = 0;
    liveRequestRevisions.current.clear();
    latestLiveRequestId.current = null;
    appliedProposalIds.current.clear();
    commitQueue.current = Promise.resolve(true);
    lastCommitOk.current = true;
  };

  useLayoutEffect(() => {
    sessionRef.current = remoteSession;
  }, [remoteSession]);

  useEffect(() => {
    if (remoteSession?.session)
      latestRevision.current = Math.max(latestRevision.current, remoteSession.draft.revision);
  }, [remoteSession]);

  useEffect(() => {
    if (capability) return;
    let cancelled = false;
    void createLocalCapability({}).then(
      ({ capability: newCapability, expiresAt }) => {
        if (cancelled) return;
        sessionStorage.setItem(CAPABILITY_KEY, newCapability);
        sessionStorage.setItem(CAPABILITY_EXPIRES_KEY, String(expiresAt));
        setCapability(newCapability);
      },
      () => setError("Labに接続できません。専用のローカル環境を起動し直してください。"),
    );
    return () => {
      cancelled = true;
    };
  }, [capability, createLocalCapability]);

  useEffect(() => {
    const coordinator = createReviewConversationCoordinator({
      debounceMs: 180,
      onPendingChange: setAssistantPending,
      startRequest: async (request: ReviewRequest) => {
        const current = sessionRef.current;
        if (!capability || !sessionId || !current?.session) return;
        const args = {
          capability,
          sessionId,
          requestId: request.requestId,
          expectedRevision: Math.max(current.draft.revision, latestRevision.current),
        };
        liveRequestRevisions.current.set(request.requestId, args.expectedRevision);
        latestLiveRequestId.current = request.requestId;
        if (request.kind === "continue") return continueReview(args);
        return sendMessage({ ...args, message: request.message ?? "" });
      },
    });
    setConversation(coordinator);
    return () => coordinator.cancel();
  }, [capability, continueReview, sendMessage, sessionId]);

  useEffect(() => {
    const proposal = remoteSession?.pendingProposal;
    if (!proposal || proposal.status !== "pending" || !capability || !sessionId) return;
    const trackedRevision = liveRequestRevisions.current.get(proposal.requestId);
    if (
      trackedRevision !== proposal.expectedRevision ||
      latestLiveRequestId.current !== proposal.requestId ||
      remoteSession.draft.revision !== proposal.expectedRevision ||
      appliedProposalIds.current.has(proposal._id)
    )
      return;

    appliedProposalIds.current.add(proposal._id);
    setApplyingProposal(true);
    void applyProposal({
      capability,
      sessionId,
      proposalId: proposal._id,
      operationId: `apply-${proposal.requestId}`,
      expectedRevision: proposal.expectedRevision,
    })
      .then((result) => {
        if (!result.ok) {
          setError(
            "AIの提案が下書きの更新と重なったため、適用しませんでした。最新の内容を確認してください。",
          );
        } else {
          setError(null);
        }
      })
      .catch(() => {
        setError("AIの変更を適用できませんでした。下書きは保持されています。");
      })
      .finally(() => {
        setApplyingProposal(false);
      });
  }, [applyProposal, capability, remoteSession, sessionId]);

  const handleImageSelect = (file: File | null) => {
    imageReaderRef.current?.abort();
    imageReaderRef.current = null;
    if (!file) {
      setImageDataUrl(null);
      setImageFileName(null);
      return;
    }
    const reader = new FileReader();
    imageReaderRef.current = reader;
    reader.onload = () => {
      if (imageReaderRef.current !== reader) return;
      if (typeof reader.result === "string") {
        setImageDataUrl(reader.result);
        setImageFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const openFromImage = async () => {
    if (!capability || !imageDataUrl || analyzingImage || starting) return;
    setAnalyzingImage(true);
    setError(null);
    setRegistered(false);
    setLocalRegistrationConfirmation(null);
    resetSessionTracking();
    try {
      const result = await analyzeReceiptImage({ capability, imageDataUrl });
      if (!result.ok) {
        const messageByCode: Record<string, string> = {
          invalid_image: "JPEG / PNG / WebP（5MB以下）のレシート画像を選んでください。",
          rate_limited: "短時間に連続実行されました。少し待ってからもう一度お試しください。",
          api_key_missing:
            "OpenAI 実モデル用キー（RECEIPT_ASSISTANT_LAB_OPENAI_API_KEY）が未設定です。dev:live で専用キーを指定して起動してください。",
          analysis_unavailable: "画像解析モードが無効です。架空レシートから続けて試せます。",
          analysis_failed:
            "画像の読み取りに失敗しました。もう一度試すか、架空レシートから続けてください。",
        };
        setError(messageByCode[result.error] ?? "画像の読み取りに失敗しました。");
        return;
      }
      sessionStorage.setItem(SESSION_KEY, result.sessionId);
      setSessionId(result.sessionId);
    } catch {
      setError("画像の読み取り中に接続エラーが発生しました。もう一度お試しください。");
    } finally {
      setAnalyzingImage(false);
    }
  };

  const openFixture = async () => {
    if (!capability || starting) return;
    setStarting(true);
    setError(null);
    setRegistered(false);
    setLocalRegistrationConfirmation(null);
    resetSessionTracking();
    try {
      const result = await createSession({ capability, fixtureId: selectedFixture });
      sessionStorage.setItem(SESSION_KEY, result.sessionId);
      setSessionId(result.sessionId);
    } catch {
      setError("架空レシートを開けませんでした。少し待ってからもう一度お試しください。");
    } finally {
      setStarting(false);
    }
  };

  const commit = (command: ReceiptReviewCommand) => {
    const queuedCommit = commitQueue.current
      .catch(() => false)
      .then(async () => {
        const current = sessionRef.current;
        if (
          !capability ||
          !sessionId ||
          !current?.session ||
          registered ||
          current.session.status === "registered"
        ) {
          lastCommitOk.current = false;
          return false;
        }
        const questionBefore = current.question;
        try {
          const result = await commitManualChange({
            capability,
            sessionId,
            operationId: crypto.randomUUID(),
            expectedRevision: Math.max(current.draft.revision, latestRevision.current),
            commands: [command],
          });
          if (!result.ok) {
            lastCommitOk.current = false;
            setError(
              result.error === "revision_conflict"
                ? "下書きが更新されたため、最新の内容を確認してもう一度編集してください。入力は画面に残しています。"
                : "この変更は反映できませんでした。入力を見直してください。",
            );
            return false;
          }
          lastCommitOk.current = true;
          setError(null);
          setLocalRegistrationConfirmation(null);
          if (result.revision !== undefined)
            latestRevision.current = Math.max(latestRevision.current, result.revision);
          if (!result.draft || typeof result.questionResolved !== "boolean") return true;
          const nextQuestion = buildReceiptReviewQuestion(result.draft, questionBefore);
          conversation?.onManualCommit({
            questionResolved: result.questionResolved,
            hasOpenQuestion: nextQuestion !== null,
          });
          return true;
        } catch {
          lastCommitOk.current = false;
          setError(
            "変更を保存できませんでした。入力内容はそのままです。接続を確認して再度保存してください。",
          );
          return false;
        }
      });
    commitQueue.current = queuedCommit;
    return queuedCommit;
  };

  const submitMessage = async (text = message) => {
    const normalized = text.trim();
    if (!normalized || assistantBusy || !conversation) return;
    if (isReady && isRegistrationRequest(normalized) && remoteSession?.session) {
      setLocalRegistrationConfirmation({
        text: normalized,
        revision: remoteSession.draft.revision,
      });
      setMessage("");
      setError(null);
      return;
    }
    setLocalRegistrationConfirmation(null);
    setMessage("");
    setError(null);
    try {
      const result = (await conversation.sendMessage(normalized)) as
        | { accepted?: boolean }
        | undefined;
      if (!result?.accepted) {
        setMessage((prev) => (prev === "" ? normalized : prev));
        setError("メッセージを送信できませんでした。入力を確認してもう一度お試しください。");
      }
    } catch {
      setMessage((prev) => (prev === "" ? normalized : prev));
      setError("メッセージを送信できませんでした。入力は保持しています。");
    }
  };

  const undo = async () => {
    if (!capability || !sessionId || !remoteSession?.session || assistantBusy) return;
    const lastAssistantEvent = [...remoteSession.recentEvents]
      .reverse()
      .find((event) => event.source === "assistant");
    if (!lastAssistantEvent) return;
    try {
      const result = await undoAssistantChange({
        capability,
        sessionId,
        operationId: crypto.randomUUID(),
        expectedRevision: remoteSession.draft.revision,
        eventRevision: lastAssistantEvent.revision,
      });
      if (!result.ok) {
        setError("そのAI変更の後に別の編集があるため、取り消しは適用されませんでした。");
        return;
      }
      setError(null);
    } catch {
      setError("AI変更を取り消せませんでした。接続を確認してください。");
    }
  };

  const register = async () => {
    if (!capability || !sessionId || !sessionRef.current?.session || registered || assistantBusy)
      return;
    // Wait for any in-flight blur commit so registration uses the saved revision (f12).
    const commitSucceeded = await commitQueue.current.catch(() => false);
    if (!commitSucceeded || !lastCommitOk.current) return;
    const latestSession = sessionRef.current;
    if (!latestSession?.session) return;
    try {
      const result = await confirmRegistration({
        capability,
        sessionId,
        operationId: crypto.randomUUID(),
        expectedRevision: Math.max(latestSession.draft.revision, latestRevision.current),
      });
      if (!result.ok) {
        setError("最新の下書き状態ではまだ試作登録できません。未解決の項目を確認してください。");
        return;
      }
      setRegistered(true);
      setLocalRegistrationConfirmation(null);
      setError(null);
    } catch {
      setError("試作登録を完了できませんでした。接続を確認してください。");
    }
  };

  if (!sessionId) {
    return (
      <Box
        sx={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          p: 2,
          bgcolor: "background.default",
        }}
      >
        <Paper variant="outlined" sx={{ maxWidth: 520, width: "100%", p: 3 }}>
          <Stack spacing={2.5}>
            <Stack
              direction="row"
              spacing={1}
              useFlexGap
              sx={{ alignItems: "center", flexWrap: "wrap" }}
            >
              <Chip size="small" color="primary" label="ローカル試作" />
              <Chip size="small" variant="outlined" label="架空データのみ" />
              <Chip
                size="small"
                color={labMode === "openai" ? "secondary" : "default"}
                variant="outlined"
                data-testid="review-lab-mode"
                label={labMode === "openai" ? "OpenAI 実モデル" : "固定スタブ"}
              />
            </Stack>
            <Box>
              <Typography variant="h5" gutterBottom sx={{ fontWeight: 700 }}>
                下書き確認ダイアログ × AIアシスタント
              </Typography>
              <Typography variant="body2" color="text.secondary">
                既存の下書き確認ダイアログの構成に下部AIアシスタントパネルを組み込んだローカルLabです。登録もこのLab内だけの疑似登録になります。
              </Typography>
            </Box>

            <Paper variant="outlined" sx={{ p: 2, bgcolor: "background.default" }}>
              <Stack spacing={1.5}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                  レシート画像から読み込む（
                  {labMode === "openai" ? "OpenAI 画像解析" : "スタブ解析"}）
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {labMode === "openai"
                    ? "添付した1枚の画像をLab専用のOpenAIアダプターで解析して下書きを作成します（個人情報を除いた架空・テスト用画像を利用してください）。"
                    : "標準のスタブモードでは外部通信を行わず、添付画像プレビュー付きの固定解析結果で動作確認できます。実画像解析は dev:live で起動してください。"}
                </Typography>
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  <Button
                    component="label"
                    variant="outlined"
                    size="small"
                    startIcon={<UploadFileIcon fontSize="small" />}
                    disabled={analyzingImage || starting}
                  >
                    {imageFileName ? `画像変更: ${imageFileName}` : "レシート画像を選択"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      hidden
                      data-testid="review-image-upload"
                      onChange={(event) => handleImageSelect(event.target.files?.[0] ?? null)}
                    />
                  </Button>
                  {imageDataUrl && (
                    <Button
                      size="small"
                      color="inherit"
                      disabled={analyzingImage || starting}
                      onClick={() => handleImageSelect(null)}
                    >
                      クリア
                    </Button>
                  )}
                </Stack>
                {imageDataUrl && (
                  <Box
                    component="img"
                    src={imageDataUrl}
                    alt="選択したレシート画像"
                    sx={{
                      maxHeight: 160,
                      width: "100%",
                      objectFit: "contain",
                      borderRadius: 1,
                      border: "1px solid",
                      borderColor: "divider",
                      bgcolor: "background.paper",
                    }}
                  />
                )}
                <Button
                  variant="contained"
                  color="secondary"
                  data-testid="review-analyze-image"
                  disabled={!capability || !imageDataUrl || analyzingImage || starting}
                  onClick={() => void openFromImage()}
                >
                  {analyzingImage ? "レシート画像を解析中…" : "このレシート画像を読み込んで開始"}
                </Button>
              </Stack>
            </Paper>

            <TextField
              select
              size="small"
              fullWidth
              label="架空レシートのシナリオ（固定fixture）"
              value={selectedFixture}
              slotProps={{
                select: { native: true },
                inputLabel: { shrink: true },
                htmlInput: { "data-testid": "review-fixture-select" },
              }}
              onChange={(event) => setSelectedFixture(event.target.value as LabFixtureId)}
            >
              {FIXTURE_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </TextField>

            <Button
              variant="contained"
              size="large"
              data-testid="review-load-fixture"
              disabled={!capability || starting || analyzingImage}
              onClick={() => void openFixture()}
            >
              {starting ? "下書きダイアログを準備中…" : "架空レシートを開く"}
            </Button>

            {error && (
              <Alert severity="error" role="alert">
                {error}
              </Alert>
            )}
          </Stack>
        </Paper>
      </Box>
    );
  }

  if (remoteSession === undefined) {
    return (
      <Box
        sx={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          p: 2,
          bgcolor: "background.default",
        }}
        aria-live="polite"
      >
        <Stack spacing={1.5} sx={{ alignItems: "center" }}>
          <CircularProgress size={32} />
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            下書きを読み込んでいます…
          </Typography>
        </Stack>
      </Box>
    );
  }

  if (remoteSession === null) {
    return (
      <Box
        sx={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          p: 2,
          bgcolor: "background.default",
        }}
      >
        <Paper variant="outlined" sx={{ maxWidth: 460, width: "100%", p: 3 }}>
          <Stack spacing={2}>
            <Typography variant="h6">この下書きを開けませんでした</Typography>
            <Typography variant="body2" color="text.secondary">
              Labの保存データに接続できないか、セッションまたは認証の期限が切れたようです。
            </Typography>
            <Button variant="contained" onClick={onHardReset}>
              認証とセッションを初期化してやり直す
            </Button>
          </Stack>
        </Paper>
      </Box>
    );
  }

  const question = remoteSession.question as ReceiptReviewQuestion | null;
  const hasAssistantChange = remoteSession.recentEvents.some(
    (event) => event.source === "assistant",
  );
  const latestAssistantEvent = [...remoteSession.recentEvents]
    .reverse()
    .find((event) => event.source === "assistant");
  const assistantChanges = (latestAssistantEvent?.changes ?? []) as ReceiptReviewChange[];
  const showRegistrationConfirmation =
    localRegistrationConfirmation?.revision === remoteSession.draft.revision && !isRegistered;

  const mergedMessages = [
    ...messagePage.results.map((entry) => ({
      id: entry.key,
      role: entry.role === "user" ? ("user" as const) : ("assistant" as const),
      text: entry.text,
    })),
    ...(showRegistrationConfirmation && localRegistrationConfirmation
      ? [
          {
            id: `local-user-confirm-${localRegistrationConfirmation.revision}`,
            role: "user" as const,
            text: localRegistrationConfirmation.text,
          },
          {
            id: `local-assistant-confirm-${localRegistrationConfirmation.revision}`,
            role: "assistant" as const,
            text: "登録できる状態やで。下の最終確認で内容を見てから登録ボタンを押してな。",
          },
        ]
      : []),
  ];

  return (
    <AssistedReviewDialog
      draft={remoteSession.draft}
      question={question}
      assistantChanges={assistantChanges}
      recentEvents={remoteSession.recentEvents.map((event) => ({
        revision: event.revision,
        operationId: event.operationId,
        source: event.source,
        changes: event.changes as ReceiptReviewChange[],
      }))}
      messages={mergedMessages}
      messageInput={message}
      onMessageInputChange={setMessage}
      onSendMessage={(text) => void submitMessage(text)}
      onCommit={commit}
      onUndo={() => void undo()}
      onRegister={() => void register()}
      onCloseToEntry={() => {
        sessionStorage.removeItem(SESSION_KEY);
        resetSessionTracking();
        setSessionId(null);
        setRegistered(false);
        setLocalRegistrationConfirmation(null);
      }}
      hasAssistantChange={hasAssistantChange}
      showRegistrationConfirmation={showRegistrationConfirmation}
      chatMinimized={chatMinimized}
      onToggleChatMinimized={() => setChatMinimized((value) => !value)}
      historyOpen={historyOpen}
      onToggleHistoryOpen={() => setHistoryOpen((value) => !value)}
      assistantBusy={assistantBusy}
      isReady={isReady}
      isRegistered={isRegistered}
      error={error}
      imageDataUrl={imageDataUrl}
    />
  );
}

export default function App() {
  const [resetNonce, setResetNonce] = useState(0);
  const handleHardReset = () => {
    clearLabStorage();
    setResetNonce((value) => value + 1);
  };
  return (
    <LabErrorBoundary onReset={handleHardReset}>
      <LabAppInner key={resetNonce} onHardReset={handleHardReset} />
    </LabErrorBoundary>
  );
}
