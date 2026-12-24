/**
 * action 層ユースケースが必要とする実行ポート群（domain interface）。
 * Convex action は db へ直接アクセスできないため、内部 query/mutation の呼び出し・
 * LINE API 送信・リトライ予約をすべてポートとして抽象化する。
 * 実装は infrastructure 層（lib/convex）が ctx.runQuery/runMutation/scheduler で提供する。
 */
import type { LineQuickReplyAction } from "../lineSummary/quickReply";
import type { LineReplyKind } from "../lineSummary/quickReply";
import type { LineImageSkipReason, LineImageJobStatus } from "./records";
import type { LineCategoryHint } from "./summaryDataReader";
import type { SummaryReplyJobArgs } from "./scheduler";

/** getImageJob の応答形状（ドメイン側）。 */
type LineImageJobView = {
  webhookEventId: string;
  userId: string;
  messageId: string;
  status: LineImageJobStatus;
  skipReason?: LineImageSkipReason;
  draftId?: string;
  analysisQuotaConsumed?: boolean;
  analysisQuotaGroupId?: string;
};

/** loadImageProcessingContext の応答形状（ドメイン側）。 */
export type LineImageProcessingContext = {
  hasUniqueActiveLink: boolean;
  hasConsent: boolean;
  groupStatus: "resolved" | "no_group" | "unresolved";
  groupId?: string;
  categories: LineCategoryHint[];
};

/** 画像ジョブの参照・遷移（内部 query/mutation 相当）。 */
export interface LineImageJobRunner {
  getImageJob(webhookEventId: string): Promise<LineImageJobView | null>;
  markImageJobSkipped(webhookEventId: string, skipReason: LineImageSkipReason): Promise<void>;
  markImageJobDrafted(webhookEventId: string, draftId: string): Promise<void>;
  markImageJobFailed(webhookEventId: string, draftId?: string): Promise<void>;
}

/** 画像処理コンテキストの読み込み（内部 query 相当）。 */
export interface LineImageContextReader {
  loadImageProcessingContext(
    userId: string,
    fixedGroupId?: string,
  ): Promise<LineImageProcessingContext>;
}

/** 画像から下書き生成まで（抽出+永続化の内部 mutation 相当）。 */
type LineImageDraftResult = { status: string; draftId: string };

export interface LineImageDraftRunner {
  createDraftFromImage(input: {
    userId: string;
    groupId: string;
    imageDataUrl: string;
    categories: LineCategoryHint[];
  }): Promise<LineImageDraftResult>;
}

export const LINE_IMAGE_ANALYSIS_QUOTA_OUTCOMES = [
  "consumed",
  "already_consumed",
  "capped",
  "membership_lost",
] as const;

/** レシート画像解析の日次利用枠（Webと共有）の消費結果。 */
export type LineImageAnalysisQuotaOutcome = (typeof LINE_IMAGE_ANALYSIS_QUOTA_OUTCOMES)[number];

/**
 * レシート画像解析の日次利用枠（Webと共有）の消費。
 * jobごとに高々1回だけ消費し、初回消費時点の所属を再確認する（atomic）。
 * 消費先groupIdはjobに残し、再試行ではactive groupへ追従せずそのグループへ固定する。
 */
export interface LineImageAnalysisQuotaRunner {
  consumeAnalysisQuota(input: {
    groupId: string;
    webhookEventId: string;
  }): Promise<{ outcome: LineImageAnalysisQuotaOutcome }>;
}

/** LINE のメッセージコンテンツ取得。 */
export type LineImageContent = { bytes: Uint8Array; contentType: string };

export interface LineImageContentReader {
  getMessageContent(messageId: string): Promise<LineImageContent>;
}

/** LINE へのテキスト応答送信。 */
export interface LineReplySender {
  sendTextReply(
    replyToken: string,
    text: string,
    quickReplyActions?: LineQuickReplyAction[],
  ): Promise<void>;
}

/** サマリ応答の組み立て（内部 query 相当）。 */
export interface LineSummaryRunner {
  buildReply(
    args: Omit<SummaryReplyJobArgs, "replyToken">,
  ): Promise<{ replyText: string; replyKind: LineReplyKind }>;
}

type SendUnlinkedGuideJobArgs = { replyToken: string; attempt?: number };

// 旧形式では予約時のリンクを復元できないため、現在のリンクで補完しない。
export type SendSummaryReplyJobArgs = Omit<SummaryReplyJobArgs, "linkId" | "lineUserId"> &
  Partial<Pick<SummaryReplyJobArgs, "linkId" | "lineUserId">> & { attempt?: number };

export type ProcessLinkedImageRetryArgs = {
  replyToken: string;
  userId: string;
  webhookEventId: string;
  messageId: string;
  attempt?: number;
};

/** action 側リトライ予約。 */
export interface LineActionScheduler {
  scheduleUnlinkedGuideRetry(delayMs: number, args: SendUnlinkedGuideJobArgs): Promise<void>;
  scheduleSummaryReplyRetry(delayMs: number, args: SendSummaryReplyJobArgs): Promise<void>;
  scheduleProcessLinkedImageRetry(
    delayMs: number,
    args: ProcessLinkedImageRetryArgs,
  ): Promise<void>;
}
