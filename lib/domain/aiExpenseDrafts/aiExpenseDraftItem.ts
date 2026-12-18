import type { ReceiptItemTaxConfirmedField } from "../receipt/tax/types";
/**
 * aiExpenseDraftItems のドメイン型。
 * Convex の generated 型には依存せず、ID は string として扱う。
 */
import type { ReceiptItemLineType } from "../receipt/discountItems";
import type {
  AmountBasis,
  TaxAllocationStatus,
  TaxRatePercent,
  TaxResolutionSource,
  TaxResolutionStatus,
} from "../receipt/tax/types";

/** aiExpenseDraftItems ドキュメントのフィールド。id/creationTime は永続化済みの場合のみ存在する。 */
export type AiExpenseDraftItemFields = {
  id?: string;
  creationTime?: number;
  groupId: string;
  draftId: string;
  itemName: string;
  lineType?: ReceiptItemLineType;
  discountTargetItemId?: string;
  amountYen: number;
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
  categoryName?: string;
  categoryId?: string;
  confidence: {
    itemName?: number;
    amountYen?: number;
    categoryName?: number;
    categoryId?: number;
  };
  warnings?: string[];
  createdAt: number;
  updatedAt: number;
};

/** レビュー更新で明細を置き換える際の入力。 */
export type DraftReviewItemInput = {
  confirmedTaxRatePercent?: TaxRatePercent | null;
  confirmedAmountBasis?: AmountBasis;
  itemId?: string;
  discountTarget?: { itemId: string } | { itemIndex: number } | null;
  itemName: string;
  lineType?: ReceiptItemLineType;
  amountYen: number;
  categoryId: string;
  confidence?: {
    itemName?: number;
    amountYen?: number;
    categoryName?: number;
    categoryId?: number;
  };
  warnings?: string[];
};
