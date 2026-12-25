import { reinterpretDraftTax } from "./reinterpretDraftTax";

/** 全明細が税配分済みかを返す。 */
export function allItemsAllocated(input: Parameters<typeof reinterpretDraftTax>[0]) {
  return reinterpretDraftTax(input).itemFields.every(
    (item) => item.taxAllocationStatus === "allocated",
  );
}
