import type { ReceiptItemTaxConfirmedField } from "../receipt/tax/types";
import type {
  AmountBasis,
  ExtractedTaxSummary,
  ReceiptTaxDecision,
  ReceiptTotalResolution,
  TaxAllocationStatus,
  TaxRatePercent,
  TaxResolutionSource,
  TaxResolutionStatus,
} from "../receipt/tax/types";
import type { ReceiptRawObservation } from "../receipt/observations";
import type { ItemSummary } from "./reviewItems";
import type {
  AiExpenseRegistrationMode,
  DerivedRegistrationSnapshot,
  ReceiptDataContractVersion,
  ReceiptInterpretationSnapshot,
  ReceiptUserOverrideSnapshot,
} from "./receiptDataContract";
import type { ReceiptItemLineType } from "../receipt/discountItems";
import type {
  AiExpenseDraftDocumentType,
  AiExpenseDraftStatus as PersistedDraftStatus,
} from "./constants";

export type AiExpenseQueueDocumentType = AiExpenseDraftDocumentType;

/** レビュー画面で扱う下書き状態。queued / analyzing の解析中 status はこの境界には出さない。 */
const REVIEWABLE_DRAFT_STATUSES = [
  "ready",
  "needs_review",
  "failed",
  "registered",
] as const satisfies readonly PersistedDraftStatus[];

export type ReviewableDraftStatus = (typeof REVIEWABLE_DRAFT_STATUSES)[number];

export function isReviewableDraftStatus(
  status: PersistedDraftStatus,
): status is ReviewableDraftStatus {
  return (REVIEWABLE_DRAFT_STATUSES as readonly PersistedDraftStatus[]).includes(status);
}

export type AiExpenseDraft = {
  _id: string;
  status: ReviewableDraftStatus;
  documentType: AiExpenseQueueDocumentType;
  imageFileName?: string;
  shopName?: string;
  paymentPlace?: string;
  payeeName?: string;
  paymentPurpose?: string;
  date?: string;
  amountYen?: number;
  categoryId?: string;
  reviewReasons: string[];
  warnings?: string[];
  taxSummaries?: Array<Omit<ExtractedTaxSummary, "confidence">>;
  receiptTotalResolution?: ReceiptTotalResolution;
  receiptTaxDecision?: ReceiptTaxDecision;
  receiptDataContractVersion?: ReceiptDataContractVersion;
  rawObservation?: ReceiptRawObservation;
  receiptInterpretation?: ReceiptInterpretationSnapshot;
  receiptUserOverride?: ReceiptUserOverrideSnapshot;
  registrationMode?: AiExpenseRegistrationMode;
  derivedRegistration?: DerivedRegistrationSnapshot;
  markerDefinitions?: Array<{ marker: string; description: string }>;
  /** 金額・税内訳判定の入力となる明細。一覧の取得では付与せず、判定（judgeDraftAmountAndTax / buildDraftListSummary）で使う。 */
  items?: AiExpenseDraftItem[];
  itemSummary?: ItemSummary;
  /** 一覧用に永続化された判定サマリ。無い下書きは一覧で未解決として扱う（明細から再判定しない）。 */
  listSummary?: DraftListSummary;
};

/**
 * aiExpenseDrafts.listSummary に保存する一覧用判定結果。
 * 一覧は保存値がある下書きの明細を読まないため、判定入力を変え得る
 * 全書き込み経路で最新化する（組み立ては buildDraftListSummary だけが担う）。
 */
export type DraftListSummary = {
  /** 金額・税内訳が解決済みか（judgeDraftAmountAndTax と同じ入力・同じ結果）。 */
  amountAndTaxResolved: boolean;
  /** 明細集計（summarizeItems と同じ。明細0件なら省略）。 */
  itemSummary?: ItemSummary;
};

/**
 * 金額・税内訳の解決判定に必要な入力。
 * 永続化レコード（_id/status が Id や広い status union の AiExpenseDraftFields）と
 * クライアントの AiExpenseDraft の両方を受けられるよう、判定に使わない _id/status を除く。
 */
export type AiExpenseDraftJudgmentInput = Omit<AiExpenseDraft, "_id" | "status">;

type AiExpenseItemTaxDetails = {
  printedAmountYen?: number;
  amountBasis?: AmountBasis;
  taxRatePercent?: TaxRatePercent | null;
  markers?: string[];
  taxMarker?: string;
  allocatedTaxYen?: number;
  taxAllocationStatus?: TaxAllocationStatus;
  normalizedAmountYen?: number;
  taxResolutionStatus?: TaxResolutionStatus;
  taxResolutionSource?: TaxResolutionSource;
  taxReviewReasons?: string[];
  taxConfirmedFields?: ReceiptItemTaxConfirmedField[];
  quantity?: number;
  unitPriceYen?: number;
};

export type AiExpenseDraftItem = AiExpenseItemTaxDetails & {
  _id?: string;
  discountTargetItemId?: string;
  itemName: string;
  lineType?: ReceiptItemLineType;
  amountYen: number;
  categoryName?: string;
  categoryId?: string;
  confidence?: {
    itemName?: number;
    amountYen?: number;
    categoryName?: number;
    categoryId?: number;
  };
  warnings?: string[];
};

export type AiExpenseDraftWithItems = {
  draft: AiExpenseDraft;
  items: AiExpenseDraftItem[];
};

export type ReviewFormValues = {
  documentType: AiExpenseQueueDocumentType;
  shopName: string;
  date: string;
  amountYen: string;
  categoryId: string;
  registrationMode: AiExpenseRegistrationMode;
};

export type ReviewItemValues = AiExpenseItemTaxDetails & {
  confirmedTaxRatePercent?: 0 | 8 | 10 | null;
  confirmedAmountBasis?: AmountBasis;
  lineTypeBeforeNegativeAmount?: ReceiptItemLineType | null;
  categoryIdBeforeNegativeAmount?: string;
  usesReceiptCategoryBeforeNegativeAmount?: boolean;
  discountTargetLinksBeforeNegativeAmount?: Array<{
    discountItemId: string;
    categoryId: string;
  }>;
  id: string;
  persistedItemId?: string;
  itemName: string;
  lineType?: ReceiptItemLineType;
  amountYen: string;
  categoryId: string;
  usesReceiptCategory?: boolean;
  discountTargetItemId?: string;
  confidence?: AiExpenseDraftItem["confidence"];
  warnings?: string[];
};

/** 確認画面で直接編集できる明細項目。 */
export type EditableReviewItemField = keyof Pick<
  ReviewItemValues,
  "itemName" | "amountYen" | "categoryId" | "lineType"
>;

export type AiExpenseReviewSubmitResult = {
  status: ReviewableDraftStatus;
  reviewReasons: string[];
};
