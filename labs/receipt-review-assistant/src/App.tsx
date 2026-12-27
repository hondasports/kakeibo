import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { HTMLAttributes, ReactNode } from "react";
import { useAction, useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { Id } from "../convex/_generated/dataModel";
import { api } from "../convex/_generated/api";
import {
  buildReceiptReviewQuestion,
  type ReceiptReviewCommand,
  type ReceiptReviewChange,
  type ReceiptReviewDraft,
  type ReceiptReviewQuestion,
} from "../shared";
import {
  createReviewConversationCoordinator,
  type ReviewRequest,
} from "./reviewConversationCoordinator";
import "./app.css";

const CAPABILITY_KEY = "receipt-review-lab-capability";
const SESSION_KEY = "receipt-review-lab-session";
const CATEGORIES = [
  { id: "food", label: "食費" },
  { id: "household", label: "日用品" },
  { id: "transport", label: "交通費" },
  { id: "other", label: "その他" },
];

type LocalRegistrationConfirmation = { text: string; revision: number };

export default function App() {
  const [capability, setCapability] = useState<string | null>(() =>
    sessionStorage.getItem(CAPABILITY_KEY),
  );
  const [sessionId, setSessionId] = useState<Id<"labReviewSessions"> | null>(
    () => sessionStorage.getItem(SESSION_KEY) as Id<"labReviewSessions"> | null,
  );
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  const commitQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [conversation, setConversation] = useState<ReturnType<
    typeof createReviewConversationCoordinator
  > | null>(null);
  const assistantBusy = assistantPending || applyingProposal;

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
      ({ capability: newCapability }) => {
        if (cancelled) return;
        sessionStorage.setItem(CAPABILITY_KEY, newCapability);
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

  const openFixture = async () => {
    if (!capability || starting) return;
    setStarting(true);
    setError(null);
    try {
      const result = await createSession({ capability, fixtureId: "categoryReview" });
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
      .catch(() => undefined)
      .then(async () => {
        const current = sessionRef.current;
        if (
          !capability ||
          !sessionId ||
          !current?.session ||
          registered ||
          current.session.status === "registered"
        )
          return false;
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
            setError(
              result.error === "revision_conflict"
                ? "下書きが更新されたため、最新の内容を確認してもう一度編集してください。入力は画面に残しています。"
                : "この変更は反映できませんでした。入力を見直してください。",
            );
            return false;
          }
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
          setError(
            "変更を保存できませんでした。入力内容はそのままです。接続を確認して再度保存してください。",
          );
          return false;
        }
      });
    commitQueue.current = queuedCommit.then(
      () => undefined,
      () => undefined,
    );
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
        setMessage(normalized);
        setError("メッセージを送信できませんでした。入力を確認してもう一度お試しください。");
      }
    } catch {
      setMessage(normalized);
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
    if (!capability || !sessionId || !remoteSession?.session || registered || assistantBusy) return;
    try {
      const result = await confirmRegistration({
        capability,
        sessionId,
        operationId: crypto.randomUUID(),
        expectedRevision: remoteSession.draft.revision,
      });
      if (result.ok) {
        setRegistered(true);
        setError(null);
      } else {
        setError("登録前の最終確認で更新が必要になりました。最新の下書きを確認してください。");
      }
    } catch {
      setError(
        "試作登録を完了できませんでした。下書きは保持されています。接続を確認して再度お試しください。",
      );
    }
  };

  if (!sessionId) {
    return (
      <LabShell>
        <section className="panel fixture-screen">
          <div className="fixture-art" aria-hidden="true">
            ▤
          </div>
          <h2>1枚のレシートから、いっしょに確認</h2>
          <p>
            架空のレシートで、フォームの先回り編集とAIとの確認を試せます。登録もこのLab内だけの疑似登録です。
          </p>
          <button
            className="primary-button"
            data-testid="review-load-fixture"
            type="button"
            disabled={!capability || starting}
            onClick={() => void openFixture()}
          >
            {starting ? "レシートを準備中…" : "架空レシートを開く"}
          </button>
          {error && (
            <p className="error-banner" role="alert">
              {error}
            </p>
          )}
        </section>
        <p className="lab-footnote">架空データのみを使うローカル試作</p>
      </LabShell>
    );
  }

  if (remoteSession === undefined) {
    return (
      <LabShell>
        <section className="panel fixture-screen" aria-live="polite">
          <div className="chat-empty-mark" aria-hidden="true">
            ◌
          </div>
          <strong>下書きを読み込んでいます…</strong>
        </section>
      </LabShell>
    );
  }

  if (remoteSession === null) {
    return (
      <LabShell>
        <section className="panel fixture-screen">
          <h2>この下書きを開けませんでした</h2>
          <p>Labの保存データに接続できないか、セッションの期限が切れたようです。</p>
          <button
            className="secondary-button"
            type="button"
            onClick={() => {
              sessionStorage.removeItem(SESSION_KEY);
              setSessionId(null);
            }}
          >
            架空レシートからやり直す
          </button>
        </section>
      </LabShell>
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
  const mergedMessages = messagePage.results.map((entry) => ({
    id: entry.key,
    role: entry.role === "user" ? ("user" as const) : ("assistant" as const),
    text: entry.text,
  }));
  const showRegistrationConfirmation =
    localRegistrationConfirmation?.revision === remoteSession.draft.revision && !isRegistered;

  return (
    <LabShell>
      <div className="lab-layout">
        <section className="panel receipt-panel" data-testid="receipt-review-form">
          <header className="panel-header">
            <div className="section-heading">
              <div>
                <h2>レシートの下書き</h2>
                <p className="panel-subtitle">入力欄を抜けると変更が保存されます</p>
              </div>
              <span
                className={`status-pill${isReady ? " is-ready" : ""}`}
                data-testid="review-status"
              >
                <span className="status-dot" aria-hidden="true" />
                {isRegistered ? "登録済み" : isReady ? "確認できる状態" : "確認中"}
              </span>
            </div>
          </header>

          <ReceiptEditor
            draft={remoteSession.draft}
            question={question}
            assistantChanges={assistantChanges}
            disabled={isRegistered}
            onCommit={commit}
            onSuggest={(suggestion) => void submitMessage(suggestion)}
          />

          <div className="action-row" style={{ padding: "0 22px 20px" }}>
            <button
              className="secondary-button"
              data-testid="review-undo"
              type="button"
              disabled={!hasAssistantChange || assistantBusy || isRegistered}
              onClick={() => void undo()}
            >
              ↶ 直前のAI変更を取り消す
            </button>
            <button
              className="primary-button"
              data-testid="review-register"
              type="button"
              disabled={!isReady || assistantBusy || isRegistered}
              onClick={() => void register()}
            >
              {isRegistered ? "試作登録済み" : "この内容で登録する"}
            </button>
          </div>
        </section>

        <section
          className={`panel chat-panel${chatMinimized ? " is-minimized" : ""}`}
          data-testid="review-chat-panel"
        >
          <header className="chat-header">
            <div className="chat-heading">
              <div className="assistant-avatar" aria-hidden="true">
                鈴
              </div>
              <div>
                <h2>いっしょに確認</h2>
                <p>
                  {assistantBusy
                    ? "返事を考えています…"
                    : question
                      ? "ひとつずつ確認します"
                      : "必要な項目を確認します"}
                </p>
              </div>
            </div>
            <div className="chat-tools">
              <button
                className="icon-button"
                data-testid="review-history-toggle"
                type="button"
                aria-expanded={historyOpen}
                aria-label={historyOpen ? "変更履歴を閉じる" : "変更履歴を開く"}
                onClick={() => setHistoryOpen((open) => !open)}
              >
                履歴
              </button>
              <button
                className="icon-button"
                data-testid="review-chat-toggle"
                type="button"
                aria-expanded={!chatMinimized}
                aria-label={chatMinimized ? "会話パネルを開く" : "会話パネルを小さくする"}
                onClick={() => setChatMinimized((minimized) => !minimized)}
              >
                {chatMinimized ? "開く" : "−"}
              </button>
            </div>
          </header>

          {!chatMinimized && (
            <>
              <div className="chat-body" data-testid="review-chat-history" aria-live="polite">
                <div className="message-list">
                  {mergedMessages.length === 0 ? (
                    <div className="chat-empty">
                      <div className="chat-empty-mark" aria-hidden="true">
                        ✳
                      </div>
                      <strong>
                        {question
                          ? questionPrompt(question, remoteSession.draft)
                          : "下書きを見ながら相談できます"}
                      </strong>
                      <p>
                        {question
                          ? "フォームを先に直しても大丈夫です。直した内容はそのまま活かします。"
                          : "商品名や金額、カテゴリの変更をまとめて伝えてください。"}
                      </p>
                    </div>
                  ) : (
                    mergedMessages.map((entry) => (
                      <article className={`message ${entry.role}`} key={entry.id}>
                        <span className="message-caption">
                          {entry.role === "assistant" ? "AI" : "あなた"}
                        </span>
                        {entry.text}
                      </article>
                    ))
                  )}
                  {assistantChanges.length > 0 && (
                    <div
                      className="change-card"
                      data-testid="review-applied-changes"
                      aria-label="AIが実際に変更した内容"
                    >
                      <strong>AIが変更しました</strong>
                      {assistantChanges.map((change, index) => (
                        <div
                          className="change-line"
                          key={`${latestAssistantEvent?.revision}-${index}`}
                        >
                          <span>{changeLabel(change, remoteSession.draft)}</span>
                          <b>
                            {changeValue(change.before)} → {changeValue(change.after)}
                          </b>
                        </div>
                      ))}
                    </div>
                  )}
                  {showRegistrationConfirmation && localRegistrationConfirmation && (
                    <>
                      <article className="message user" data-testid="review-registration-request">
                        <span className="message-caption">あなた</span>
                        {localRegistrationConfirmation.text}
                      </article>
                      <article
                        className="message assistant"
                        data-testid="review-registration-confirmation"
                      >
                        <span className="message-caption">確認</span>
                        登録する内容を確認してください。登録ボタンを押すまで保存されません。
                        <div className="change-card" aria-label="登録内容の確認">
                          <div className="change-line">
                            <span>お店</span>
                            <b>{remoteSession.draft.shopName || "未設定"}</b>
                          </div>
                          <div className="change-line">
                            <span>利用日</span>
                            <b>{remoteSession.draft.date || "未設定"}</b>
                          </div>
                          <div className="change-line">
                            <span>支払額</span>
                            <b>{yen(remoteSession.draft.amountYen)}</b>
                          </div>
                          {remoteSession.draft.items.map((item) => (
                            <div className="change-line" key={`confirm-${item.id}`}>
                              <span>
                                {item.itemName}
                                {item.memo ? ` · ${item.memo}` : ""}
                              </span>
                              <b>
                                {yen(item.amountYen)} · {categoryLabel(item.categoryId)}
                              </b>
                            </div>
                          ))}
                        </div>
                        <button
                          className="primary-button"
                          data-testid="review-confirm-registration"
                          type="button"
                          disabled={assistantBusy || !isReady}
                          onClick={() => void register()}
                        >
                          内容を確認して登録する
                        </button>
                      </article>
                    </>
                  )}
                  {assistantBusy && (
                    <div className="message assistant" role="status">
                      内容を見直しています…
                    </div>
                  )}
                </div>
              </div>
              {historyOpen && (
                <div className="history-drawer" data-testid="review-history">
                  <h3>下書きの変更履歴</h3>
                  {remoteSession.recentEvents.length === 0 ? (
                    <div className="history-event">まだ変更はありません</div>
                  ) : (
                    remoteSession.recentEvents.map((event) => (
                      <div className="history-event" key={`${event.revision}-${event.operationId}`}>
                        <strong>
                          revision {event.revision} ·{" "}
                          {event.source === "assistant"
                            ? "AI"
                            : event.source === "user"
                              ? "手動"
                              : "確認"}
                        </strong>
                        <span>
                          {new Date(event.createdAt).toLocaleTimeString("ja-JP", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
              <form
                className="chat-footer"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitMessage();
                }}
              >
                <div className="chat-input-row">
                  <textarea
                    className="chat-input"
                    data-testid="review-chat-input"
                    aria-label="AIへのメッセージ"
                    placeholder="たとえば「洗剤は日用品にして」"
                    value={message}
                    rows={1}
                    onChange={(event) => setMessage(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        void submitMessage();
                      }
                    }}
                  />
                  <button
                    className="primary-button chat-send"
                    data-testid="review-send"
                    type="submit"
                    aria-label="メッセージを送信"
                    disabled={!message.trim() || assistantBusy || isRegistered}
                  >
                    送信
                  </button>
                </div>
                <p className="chat-helper">
                  入力中の内容は送信されません。送信した内容だけを使います。
                </p>
              </form>
            </>
          )}
        </section>
      </div>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {isRegistered && (
        <p className="success-banner" role="status">
          このレシートはLab内で試作登録されました。家計簿の通常データには保存されません。
        </p>
      )}
      <p className="lab-footnote">この画面の入力・会話・試作登録は専用Labに保存されます</p>
    </LabShell>
  );
}

function LabShell({ children }: { children: ReactNode }) {
  return (
    <main className="lab-page">
      <div className="lab-topbar">
        <span className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">
            鈴
          </span>{" "}
          Suzumemo
        </span>
        <span className="lab-badge">
          <span className="status-dot" aria-hidden="true" /> ローカル試作
        </span>
      </div>
      <header className="lab-title-row">
        <div>
          <h1>レシートを確認</h1>
          <p>フォームと会話のどちらで直しても、ひとつの下書きに反映されます。</p>
        </div>
        <span className="fixture-pill">架空データのみ</span>
      </header>
      {children}
    </main>
  );
}

function ReceiptEditor({
  draft,
  question,
  assistantChanges,
  disabled,
  onCommit,
  onSuggest,
}: {
  draft: ReceiptReviewDraft;
  question: ReceiptReviewQuestion | null;
  assistantChanges: ReceiptReviewChange[];
  disabled: boolean;
  onCommit: (command: ReceiptReviewCommand) => Promise<boolean>;
  onSuggest: (text: string) => void;
}) {
  const validationReady = draft.reviewReasons.length === 0;
  const assistantHeaderFields = assistantChanges
    .filter((change) => change.command.type === "set_header")
    .map((change) => (change.command.type === "set_header" ? change.command.field : ""));
  const highlightedHeader = question?.field;
  return (
    <div className="receipt-body">
      <div className="field-grid">
        <EditableField
          label="お店"
          value={draft.shopName ?? ""}
          highlighted={
            highlightedHeader === "shopName" || assistantHeaderFields.includes("shopName")
          }
          disabled={disabled}
          onCommit={(value) =>
            onCommit({ type: "set_header", field: "shopName", value: value || undefined })
          }
        />
        <EditableField
          label="利用日"
          type="date"
          value={draft.date ?? ""}
          highlighted={highlightedHeader === "date" || assistantHeaderFields.includes("date")}
          disabled={disabled}
          onCommit={(value) =>
            onCommit({ type: "set_header", field: "date", value: value || undefined })
          }
        />
      </div>

      <div className="receipt-total">
        <span>支払額</span>
        <strong data-testid="review-total">{yen(draft.amountYen)}</strong>
      </div>
      <EditableField
        label="支払額を編集"
        type="number"
        inputMode="numeric"
        inputTestId="review-total-input"
        value={draft.amountYen === undefined ? "" : String(draft.amountYen)}
        highlighted={
          highlightedHeader === "amountYen" || assistantHeaderFields.includes("amountYen")
        }
        disabled={disabled}
        onCommit={(value) => {
          const amount = value === "" ? undefined : Number(value);
          return onCommit({ type: "set_header", field: "amountYen", value: amount });
        }}
      />

      <div className="section-heading items-heading">
        <div>
          <h2>明細</h2>
          <p className="panel-subtitle">{draft.items.length}点 · 変更した項目はひとつずつ保存</p>
        </div>
      </div>
      <div className="item-list">
        {draft.items.map((item, index) => {
          const isQuestionItem = question?.itemId === item.id;
          const changedItemFields = assistantChanges
            .filter(
              (change) => change.command.type === "set_item" && change.command.itemId === item.id,
            )
            .map((change) => (change.command.type === "set_item" ? change.command.field : ""));
          return (
            <article
              className={`item-row${isQuestionItem || changedItemFields.length > 0 ? " is-highlighted" : ""}`}
              key={item.id}
              data-testid={`review-item-${item.id}`}
            >
              <div className="item-heading">
                <strong>
                  {isQuestionItem ? "AIが確認中 · " : ""}明細 {index + 1}
                </strong>
                {isQuestionItem && <span className="question-chip">確認が必要</span>}
              </div>
              <div className="item-fields">
                <EditableField
                  label="商品名"
                  value={item.itemName}
                  highlighted={changedItemFields.includes("itemName")}
                  disabled={disabled}
                  onCommit={(value) =>
                    onCommit({ type: "set_item", itemId: item.id, field: "itemName", value })
                  }
                />
                <EditableField
                  label="金額"
                  type="number"
                  inputMode="numeric"
                  value={String(item.amountYen)}
                  highlighted={changedItemFields.includes("amountYen")}
                  disabled={disabled}
                  className="item-amount"
                  onCommit={(value) => {
                    const amount = Number(value);
                    if (Number.isInteger(amount)) {
                      return onCommit({
                        type: "set_item",
                        itemId: item.id,
                        field: "amountYen",
                        value: amount,
                      });
                    }
                    return Promise.resolve(false);
                  }}
                />
              </div>
              <div className="item-field" style={{ marginTop: 8 }}>
                <label htmlFor={`category-${item.id}`}>カテゴリ</label>
                <select
                  id={`category-${item.id}`}
                  data-testid={`review-category-${item.id}`}
                  value={item.categoryId ?? ""}
                  disabled={disabled}
                  onChange={(event) =>
                    onCommit({
                      type: "set_item",
                      itemId: item.id,
                      field: "categoryId",
                      value: event.target.value || undefined,
                    })
                  }
                >
                  <option value="">カテゴリを選ぶ</option>
                  {CATEGORIES.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.label}
                    </option>
                  ))}
                </select>
              </div>
              <EditableField
                label="メモ"
                value={item.memo ?? ""}
                inputTestId={`review-memo-${item.id}`}
                highlighted={changedItemFields.includes("memo")}
                disabled={disabled}
                onCommit={(value) =>
                  onCommit({
                    type: "set_item",
                    itemId: item.id,
                    field: "memo",
                    value: value || undefined,
                  })
                }
              />
            </article>
          );
        })}
      </div>

      {question ? (
        <div className="question-banner" data-testid="review-question">
          <div className="question-topline">
            <span className="question-chip">
              <span className="status-dot" aria-hidden="true" /> ひとつ確認
            </span>
            <span>質問 {question.id}</span>
          </div>
          <p>{questionPrompt(question, draft)}</p>
          {question.reason === "ambiguous_category" && (
            <div className="suggestion-row">
              {CATEGORIES.map((category) => (
                <button
                  className="suggestion-button"
                  key={category.id}
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onSuggest(`${questionItemName(question, draft)}は${category.label}にして`)
                  }
                >
                  {category.label}にする
                </button>
              ))}
            </div>
          )}
          {question.reason === "multiple_categories" && (
            <div className="suggestion-row">
              <button
                className="suggestion-button"
                data-testid="review-confirm-multiple-categories"
                type="button"
                disabled={disabled}
                onClick={() =>
                  void onCommit({
                    type: "set_header",
                    field: "multiCategoryConfirmed",
                    value: true,
                  })
                }
              >
                複数カテゴリで登録する
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="success-banner" data-testid="review-ready-note">
          {validationReady
            ? "確認できる状態です。内容を見てから登録してください。"
            : "質問の返事を待っています。フォームは続けて編集できます。"}
        </div>
      )}
    </div>
  );
}

function EditableField({
  label,
  value,
  onCommit,
  disabled,
  type = "text",
  inputMode,
  inputTestId,
  highlighted = false,
  className = "",
}: {
  label: string;
  value: string;
  onCommit: (value: string) => Promise<boolean>;
  disabled: boolean;
  type?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  inputTestId?: string;
  highlighted?: boolean;
  className?: string;
}) {
  const [currentValue, setCurrentValue] = useState(value);
  const focused = useRef(false);
  const dirty = useRef(false);
  useEffect(() => {
    if (!focused.current && !dirty.current) setCurrentValue(value);
  }, [value]);

  return (
    <div className={`field${highlighted ? " is-highlighted" : ""} ${className}`}>
      <label>
        {label}
        <input
          type={type}
          data-testid={inputTestId}
          inputMode={inputMode}
          value={currentValue}
          disabled={disabled}
          onFocus={() => {
            focused.current = true;
          }}
          onChange={(event) => {
            dirty.current = true;
            setCurrentValue(event.target.value);
          }}
          onBlur={() => {
            focused.current = false;
            if (currentValue !== value) {
              void onCommit(currentValue).then((applied) => {
                if (applied) dirty.current = false;
              });
            } else {
              dirty.current = false;
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && type !== "date") event.currentTarget.blur();
          }}
        />
      </label>
    </div>
  );
}

function questionPrompt(question: ReceiptReviewQuestion, draft: ReceiptReviewDraft) {
  if (question.reason === "ambiguous_category")
    return `${questionItemName(question, draft)}は日用品にしますか？`;
  if (question.reason === "amount_mismatch") {
    const itemTotal = draft.items.reduce((total, item) => total + item.amountYen, 0);
    const difference = (draft.amountYen ?? itemTotal) - itemTotal;
    return `明細の合計は${yen(itemTotal)}、支払額は${yen(draft.amountYen)}です。${yen(Math.abs(difference))}の差があるため、支払額を確認してください。`;
  }
  if (question.reason === "multiple_categories")
    return "複数のカテゴリに分けて登録してもよいですか？";
  if (question.reason === "missing_required_field")
    return "登録に必要な項目が不足しています。下書きを確認してください。";
  if (question.reason === "low_confidence")
    return "読み取りに自信がない項目があります。表示されている内容を確認してください。";
  if (question.reason === "user_confirmation_required")
    return "この内容で合っているか確認してください。";
  if (question.reason === "ambiguous_document_type")
    return "これはレシートとして登録してええかな？";
  return "この項目を確認してもらえる？";
}

function questionItemName(question: ReceiptReviewQuestion, draft: ReceiptReviewDraft) {
  return draft.items.find((item) => item.id === question.itemId)?.itemName ?? "この明細";
}

function categoryLabel(categoryId?: string) {
  return CATEGORIES.find((category) => category.id === categoryId)?.label ?? "未設定";
}

function isRegistrationRequest(message: string) {
  return /^(登録して|登録お願いします|この内容で登録|登録をお願いします)[。！!]?$/u.test(
    message.trim(),
  );
}

function changeLabel(change: ReceiptReviewChange, draft: ReceiptReviewDraft) {
  const { command } = change;
  if (command.type === "set_header") {
    const labels: Record<string, string> = {
      shopName: "お店",
      date: "利用日",
      amountYen: "支払額",
      categoryId: "カテゴリ",
      documentType: "書類の種類",
    };
    return labels[command.field] ?? command.field;
  }
  if (command.type === "set_item") {
    const item = draft.items.find((current) => current.id === command.itemId);
    const labels: Record<string, string> = {
      itemName: "商品名",
      amountYen: "金額",
      categoryId: "カテゴリ",
      memo: "メモ",
      taxRatePercent: "税率",
    };
    return `${item?.itemName ?? "明細"} · ${labels[command.field] ?? command.field}`;
  }
  if (command.type === "add_item") return `${command.item.itemName} · 明細を追加`;
  const item = draft.items.find((current) => current.id === command.itemId);
  return `${item?.itemName ?? "明細"} · 明細を削除`;
}

function changeValue(value: unknown) {
  if (value === undefined || value === null || value === "") return "未設定";
  if (typeof value === "number" && Number.isFinite(value)) return yen(value);
  if (typeof value === "string")
    return CATEGORIES.find((category) => category.id === value)?.label ?? value;
  if (typeof value === "object" && "itemName" in value) return String(value.itemName);
  return String(value);
}

function yen(value?: number) {
  if (value === undefined) return "未入力";
  return `¥${new Intl.NumberFormat("ja-JP").format(value)}`;
}
