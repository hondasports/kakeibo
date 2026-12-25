import { judgeDraftAmountAndTax } from "./draftAmountTaxJudgment";

export function isResolvedForTest(draft: Parameters<typeof judgeDraftAmountAndTax>[0]) {
  return judgeDraftAmountAndTax(draft).status === "resolved";
}
