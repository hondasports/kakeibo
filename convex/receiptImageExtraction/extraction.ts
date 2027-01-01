import type { ActionCtx } from "../_generated/server";
import { requireAuthenticatedUserId } from "../users/auth";
import { ReceiptImageExtractionDomainError } from "../../lib/domain/receiptImageExtraction/rules";
import { createReceiptExtractorDeps } from "../../lib/convex/receiptImageExtraction/extractorDeps";
import type {
  ExtractReceiptFieldsArgs,
  ExtractReceiptFieldsResult,
} from "../../lib/convex/receiptImageExtraction/types";
import { extractReceiptFields as extractReceiptFieldsUsecase } from "../../lib/usecase/receiptImageExtraction";
import { toConvexEndpointError } from "../lib/errors";

export async function extractReceiptFieldsFromImage(
  args: ExtractReceiptFieldsArgs,
): Promise<ExtractReceiptFieldsResult> {
  try {
    return await extractReceiptFieldsUsecase(createReceiptExtractorDeps(), args);
  } catch (error) {
    toConvexEndpointError(error, [ReceiptImageExtractionDomainError]);
  }
}

export async function extractReceiptFieldsHandler(
  ctx: ActionCtx,
  args: ExtractReceiptFieldsArgs,
): Promise<ExtractReceiptFieldsResult> {
  // 解析処理自体は認証を確認する。呼び出し元がグループと同意を確認する。
  await requireAuthenticatedUserId(ctx);
  return extractReceiptFieldsFromImage(args);
}
