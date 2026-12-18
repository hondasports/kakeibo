import type { AiExpenseDraftStatus } from "../../lib/domain/aiExpenseDrafts/constants";
import type { Id } from "../../convex/_generated/dataModel";
import type { ReceiptItemLineType } from "../../lib/domain/receipt/discountItems";
import type { AiExpenseRegistrationMode } from "../../lib/domain/aiExpenseDrafts/receiptDataContract";
import type { AmountBasis } from "../../lib/domain/receipt/tax/types";
import type {
  AiExpenseDraft,
  AiExpenseDraftItem,
  AiExpenseQueueDocumentType,
  AiExpenseReviewSubmitResult,
} from "../../lib/domain/aiExpenseDrafts/reviewTypes";

export type AiExpenseQueueStatus = AiExpenseDraftStatus | "adding" | "registering";

/**
 * キュー項目の材料となる下書き。永続化 status を持つ一覧レコードと
 * レビュー用 DTO（status が絞られた AiExpenseDraft）の両方を受ける。
 */
export type AiExpenseQueueDraftSource = Omit<AiExpenseDraft, "status"> & {
  status: AiExpenseDraftStatus;
};

export type AiExpenseQueueItem = {
  id: string;
  fileName?: string;
  previewImageDataUrl?: string;
  failureHint?: string;
  warnings?: string[];
  /** セッション中だけ使う解析ジョブとの紐付け。永続化しない。 */
  jobId?: string;
  /** セッション中だけ使う解析バッチとの紐付け。永続化しない。 */
  batchId?: string;
  status: AiExpenseQueueStatus;
  documentType: AiExpenseQueueDocumentType;
  title?: string;
  amountYen?: number;
  date?: string;
  categoryName?: string;
  reviewReasons?: string[];
  /** 保存済みの金額・税が解決しているか（listSummary）。一覧で信頼度の理由を外す判定に使う。 */
  amountAndTaxResolved?: boolean;
  itemTotalYen?: number;
  itemDifferenceYen?: number;
  hasUncategorizedItems?: boolean;
  hasLowConfidenceItems?: boolean;
  categoryAggregates?: Array<{
    categoryId: string;
    categoryName?: string;
    amountYen: number;
  }>;
  registrationMode?: AiExpenseRegistrationMode;
};

export type QueueSectionKey = "processing" | "ready" | "needs_review" | "failed" | "registered";

export type AiExpenseQueueCategory = {
  _id: Id<"categories"> | string;
  name: string;
  color: string;
};

export type AiExpenseQueuePanelProps = {
  initialItems?: AiExpenseQueueItem[];
  categories?: AiExpenseQueueCategory[];
  initialReviewDrafts?: Record<string, AiExpenseDraft>;
  initialReviewDraftItems?: Record<string, AiExpenseDraftItem[]>;
  onReviewSubmit?: (
    draftId: string,
    values: {
      documentType: AiExpenseQueueDocumentType;
      shopName: string;
      date: string;
      amountYen: number;
      categoryId: string;
      items?: Array<{
        confirmedTaxRatePercent?: 0 | 8 | 10 | null;
        confirmedAmountBasis?: AmountBasis;
        itemName: string;
        lineType?: ReceiptItemLineType;
        amountYen: number;
        categoryId: string;
      }>;
      registrationMode?: AiExpenseRegistrationMode;
    },
    registerAfterUpdate: boolean,
  ) => Promise<AiExpenseReviewSubmitResult> | AiExpenseReviewSubmitResult;
};
