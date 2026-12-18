import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RECEIPT_TAX_CHOICE_FIELDS } from "../../../../lib/domain/aiExpenseDrafts/receiptDataContract";
import { ReviewDialog } from "../components/ReviewDialog";
import type {
  AiExpenseDraft,
  AiExpenseDraftItem,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import { useReviewDialog } from "./useReviewDialog";

const { mutation } = vi.hoisted(() => ({ mutation: vi.fn() }));
vi.mock("convex/react", () => ({ useQuery: () => undefined, useMutation: () => mutation }));

const categories = [
  { _id: "food", name: "食費", color: "#886644" },
  { _id: "other", name: "その他", color: "#446688" },
];
const initialItem: AiExpenseDraftItem = {
  _id: "item",
  itemName: "商品",
  amountYen: 100,
  printedAmountYen: 100,
  amountBasis: "tax_excluded",
  taxRatePercent: 8,
  allocatedTaxYen: 8,
  normalizedAmountYen: 108,
  taxAllocationStatus: "allocated",
  taxResolutionStatus: "resolved",
  taxResolutionSource: "item_explicit",
  categoryId: "food",
};

function savedGlobalChoiceDraft(): AiExpenseDraft {
  const draft: AiExpenseDraft = {
    _id: "draft",
    status: "needs_review",
    documentType: "receipt",
    shopName: "テスト店舗",
    date: "2026-10-05",
    amountYen: 108,
    categoryId: "food",
    reviewReasons: [],
    receiptTaxDecision: {
      priceTaxTreatment: "excluded",
      taxRateComposition: "rate8",
      resolutionStatus: "verified",
      resolutionSource: "user",
      evidence: [],
      reasons: [],
      candidates: [],
      taxAmount: { roundingMethod: "round", source: "estimated", estimatedTaxYen: 8 },
    },
    taxSummaries: [
      {
        taxRatePercent: 8,
        taxMode: "external",
        taxableAmountYen: 100,
        taxableAmountBasis: "tax_excluded",
        taxYen: 8,
        roundingMethod: "round",
        warnings: [],
      },
    ],
  };
  draft.receiptUserOverride = {
    source: "user",
    updatedAt: 1,
    fields: Object.values(RECEIPT_TAX_CHOICE_FIELDS),
    values: {
      status: draft.status,
      documentType: draft.documentType,
      shopName: draft.shopName,
      date: draft.date,
      amountYen: draft.amountYen,
      categoryId: draft.categoryId,
      receiptTaxDecision: draft.receiptTaxDecision,
      taxSummaries: draft.taxSummaries?.map((summary) => ({ ...summary, confidence: {} })),
      confidence: {},
      warnings: [],
      reviewReasons: [],
      items: [{ ...initialItem, confidence: {} }],
    },
  };
  return draft;
}

type ReviewState = ReturnType<typeof useReviewDialog>;
const corrections = [
  {
    label: "個別税率",
    item: {
      ...initialItem,
      taxRatePercent: 10 as const,
      taxAllocationStatus: "unallocated" as const,
    },
    change: (review: ReviewState) => review.handleTaxRateChange("item", 10),
  },
  {
    label: "個別の税込／税抜",
    item: {
      ...initialItem,
      amountBasis: "tax_included" as const,
      taxAllocationStatus: "unallocated" as const,
    },
    change: (review: ReviewState) => review.handleAmountBasisChange("item", "tax_included"),
  },
  {
    label: "全体税の再計算",
    item: initialItem,
    change: (review: ReviewState) => review.handleApplyReceiptTaxSettings(),
  },
];

describe("税修正応答と全体税設定の同期", () => {
  it("表示中の税設定の確認は税率と税込／税抜を1回のリクエストで送る", async () => {
    mutation.mockReset();
    mutation.mockResolvedValue({ draft: savedGlobalChoiceDraft(), items: [initialItem] });
    const { result } = renderHook(() =>
      useReviewDialog({
        initialReviewDrafts: { draft: savedGlobalChoiceDraft() },
        initialReviewDraftItems: { draft: [initialItem] },
        categories,
        onReviewSubmit: vi.fn(),
      }),
    );
    act(() => result.current.handleOpenReview("draft"));
    act(() => result.current.handleConfirmItemTax("item", 8, "tax_excluded"));
    await waitFor(() =>
      expect(mutation).toHaveBeenCalledExactlyOnceWith({
        draftId: "draft",
        itemId: "item",
        taxRatePercent: 8,
        amountBasis: "tax_excluded",
      }),
    );
  });
  it.each(corrections)(
    "$label の成功後は古い全体設定を再適用・再送しない",
    async ({ item, change }) => {
      mutation.mockReset();
      const user = userEvent.setup();
      const draft = savedGlobalChoiceDraft();
      const onReviewSubmit = vi
        .fn()
        .mockResolvedValue({ status: "needs_review", reviewReasons: [] });
      const { result } = renderHook(() =>
        useReviewDialog({
          initialReviewDrafts: { draft },
          initialReviewDraftItems: { draft: [initialItem] },
          categories,
          onReviewSubmit,
        }),
      );
      act(() => result.current.handleOpenReview("draft"));
      expect(result.current.reviewForm).not.toHaveProperty("priceTaxTreatment");
      act(() => {
        result.current.handleReviewFieldChange("shopName", "未保存の店名");
        result.current.handleReviewFieldChange("date", "2026-10-04");
        result.current.handleReviewFieldChange("amountYen", "109");
        result.current.handleReviewFieldChange("categoryId", "other");
        result.current.handleReviewItemChange("item", "itemName", "未保存の商品名");
      });

      const updatedItems = [
        {
          ...item,
          allocatedTaxYen: item.taxAllocationStatus === "allocated" ? 8 : 0,
          normalizedAmountYen: item.taxAllocationStatus === "allocated" ? 108 : 100,
        },
      ];
      const updatedDraft = {
        ...draft,
        taxSummaries: draft.taxSummaries,
        receiptUserOverride: {
          ...draft.receiptUserOverride!,
          // 商品・内訳の補正後はサーバーが以前の全体choiceを解除する。
          fields: ["receiptTaxDecision", "items"],
          values: { ...draft.receiptUserOverride!.values, items: updatedItems },
        },
      };
      mutation.mockResolvedValue({ draft: updatedDraft, items: updatedItems });
      act(() => change(result.current));
      await waitFor(() => expect(mutation).toHaveBeenCalledOnce());
      await waitFor(() => expect(result.current.selectedReviewDraft).toEqual(updatedDraft));
      expect(result.current.reviewForm).toMatchObject({
        shopName: "未保存の店名",
        date: "2026-10-04",
        amountYen: "109",
        categoryId: "other",
        registrationMode: "detailed",
      });
      expect(result.current.reviewItems[0]).toMatchObject({
        taxRatePercent: item.taxRatePercent,
        amountBasis: item.amountBasis,
        taxAllocationStatus: item.taxAllocationStatus,
        itemName: "未保存の商品名",
        categoryId: "other",
      });

      const review = result.current;
      render(
        <ReviewDialog
          open
          categories={categories}
          isReviewDraftLoading={false}
          isReviewDraftNotFound={false}
          selectedReviewDraft={review.selectedReviewDraft}
          reviewError={review.reviewError}
          reviewForm={review.reviewForm}
          reviewItems={review.reviewItems}
          isCategorySplit={review.isCategorySplit}
          reviewSubmitting={review.reviewSubmitting}
          onClose={review.handleCloseReview}
          onFieldChange={review.handleReviewFieldChange}
          onItemChange={review.handleReviewItemChange}
          onAddItem={review.handleAddReviewItem}
          onRemoveItem={review.handleRemoveReviewItem}
          onCategorySplitChange={review.handleCategorySplitChange}
          onAssignCategoryToItems={review.handleAssignCategoryToItems}
          onDiscountTargetChange={review.handleDiscountTargetChange}
          onSubmit={review.handleSubmitReview}
          onResetToAiInterpretation={review.handleResetToAiInterpretation}
          onTaxRateChange={review.handleTaxRateChange}
          onAmountBasisChange={review.handleAmountBasisChange}
        />,
      );
      const card = screen.getByText("未保存の商品名").closest("details")!;
      await user.click(card.querySelector("summary")!);
      if (item.taxAllocationStatus === "unallocated") {
        expect(within(card).getByText("登録額（税込）：未確定")).toBeVisible();
        expect(screen.queryByText("登録額: 108円（税込）")).not.toBeInTheDocument();
      }

      await act(() => result.current.handleSubmitReview(false));
      expect(onReviewSubmit).toHaveBeenCalledWith(
        "draft",
        expect.objectContaining({
          shopName: "未保存の店名",
          date: "2026-10-04",
          amountYen: 109,
          categoryId: "other",
          items: [expect.objectContaining({ itemName: "未保存の商品名", categoryId: "other" })],
        }),
        false,
      );
    },
  );
});

describe("追加した保存前明細の税設定", () => {
  function renderCurrentReview(review: ReviewState) {
    return render(
      <ReviewDialog
        open
        categories={categories}
        isReviewDraftLoading={false}
        isReviewDraftNotFound={false}
        selectedReviewDraft={review.selectedReviewDraft}
        reviewError={review.reviewError}
        reviewForm={review.reviewForm}
        reviewItems={review.reviewItems}
        isCategorySplit={review.isCategorySplit}
        reviewSubmitting={review.reviewSubmitting}
        onClose={review.handleCloseReview}
        onFieldChange={review.handleReviewFieldChange}
        onItemChange={review.handleReviewItemChange}
        onAddItem={review.handleAddReviewItem}
        onRemoveItem={review.handleRemoveReviewItem}
        onCategorySplitChange={review.handleCategorySplitChange}
        onAssignCategoryToItems={review.handleAssignCategoryToItems}
        onDiscountTargetChange={review.handleDiscountTargetChange}
        onSubmit={review.handleSubmitReview}
        onResetToAiInterpretation={review.handleResetToAiInterpretation}
        onTaxRateChange={review.handleTaxRateChange}
        onAmountBasisChange={review.handleAmountBasisChange}
        onConfirmItemTax={review.handleConfirmItemTax}
      />,
    );
  }

  async function openItemRow(text: string, user: ReturnType<typeof userEvent.setup>) {
    const row = screen.getAllByText(text)[0].closest("details");
    expect(row).not.toBeNull();
    if (!row!.hasAttribute("open")) {
      await user.click(row!.querySelector("summary")!);
    }
    return row!;
  }

  it("追加した行に税率・表示価格の選択欄と保存前の注記を出し、保存済み行の注記は変えない", async () => {
    const user = userEvent.setup();
    const { result } = renderHook(() =>
      useReviewDialog({
        initialReviewDrafts: { draft: savedGlobalChoiceDraft() },
        initialReviewDraftItems: { draft: [initialItem] },
        categories,
      }),
    );
    act(() => result.current.handleOpenReview("draft"));
    const now = vi.spyOn(Date, "now");
    now.mockReturnValueOnce(1_700_000_000_000).mockReturnValueOnce(1_700_000_000_001);
    act(() => result.current.handleAddReviewItem());
    act(() => result.current.handleAddReviewItem());
    now.mockRestore();
    const addedRows = result.current.reviewItems.slice(-2);
    expect(addedRows[0].id).not.toBe(addedRows[1].id);
    act(() => result.current.handleReviewItemChange(addedRows[1].id, "itemName", "追加商品"));

    renderCurrentReview(result.current);

    const blankRow = await openItemRow("明細 2", user);
    expect(within(blankRow).getByRole("combobox", { name: "明細 2の税率" })).toBeInTheDocument();
    expect(
      within(blankRow).getByRole("combobox", { name: "明細 2の表示価格" }),
    ).toBeInTheDocument();
    expect(
      within(blankRow).getByText("税率・税込／税抜は「下書きを保存」で保存されます"),
    ).toBeInTheDocument();

    const namedRow = await openItemRow("追加商品", user);
    expect(within(namedRow).getByRole("combobox", { name: "追加商品の税率" })).toBeInTheDocument();
    expect(
      within(namedRow).getByRole("combobox", { name: "追加商品の表示価格" }),
    ).toBeInTheDocument();
    expect(
      within(namedRow).getByText("税率・税込／税抜は「下書きを保存」で保存されます"),
    ).toBeInTheDocument();

    const persistedRow = await openItemRow("商品", user);
    expect(
      within(persistedRow).getByText("税率・税込／税抜の変更は、その都度下書きに保存されます"),
    ).toBeInTheDocument();
  });

  it("追加した行の税選択は税mutationを呼ばず、画面内の確認値を更新する", () => {
    mutation.mockReset();
    mutation.mockResolvedValue({ status: "needs_review", reviewReasons: [] });
    const { result } = renderHook(() =>
      useReviewDialog({
        initialReviewDrafts: { draft: savedGlobalChoiceDraft() },
        initialReviewDraftItems: { draft: [initialItem] },
        categories,
      }),
    );
    act(() => result.current.handleOpenReview("draft"));
    act(() => result.current.handleAddReviewItem());
    const addedId = result.current.reviewItems.at(-1)!.id;
    act(() => {
      result.current.handleReviewItemChange(addedId, "itemName", "追加商品");
      result.current.handleReviewItemChange(addedId, "amountYen", "100");
      result.current.handleReviewItemChange(addedId, "categoryId", "food");
    });
    mutation.mockClear();

    act(() => result.current.handleTaxRateChange(addedId, 10));

    expect(mutation).not.toHaveBeenCalled();
    expect(result.current.reviewItems.at(-1)).toMatchObject({
      taxRatePercent: 10,
      confirmedTaxRatePercent: 10,
    });
    expect(result.current.reviewItems.at(-1)!.taxConfirmedFields).toContain("taxRatePercent");

    act(() => result.current.handleAmountBasisChange(addedId, "tax_excluded"));

    expect(mutation).not.toHaveBeenCalled();
    expect(result.current.reviewItems.at(-1)).toMatchObject({
      amountBasis: "tax_excluded",
      confirmedAmountBasis: "tax_excluded",
    });
    expect(result.current.reviewItems.at(-1)!.taxConfirmedFields).toHaveLength(2);
    expect(result.current.reviewItems.at(-1)!.taxConfirmedFields).toEqual(
      expect.arrayContaining(["amountBasis", "taxRatePercent"]),
    );
  });

  it("負額で割引へ変わった追加行は画面内の行種別記録を保存payloadへ送らない", async () => {
    mutation.mockReset();
    mutation.mockResolvedValue({ status: "needs_review", reviewReasons: [] });
    const { result } = renderHook(() =>
      useReviewDialog({
        initialReviewDrafts: { draft: savedGlobalChoiceDraft() },
        initialReviewDraftItems: { draft: [initialItem] },
        categories,
      }),
    );
    act(() => result.current.handleOpenReview("draft"));
    act(() => result.current.handleAddReviewItem());
    const addedId = result.current.reviewItems.at(-1)!.id;
    act(() => {
      result.current.handleReviewItemChange(addedId, "itemName", "追加行");
      result.current.handleReviewItemChange(addedId, "amountYen", "-10");
    });
    expect(result.current.reviewItems.at(-1)).toMatchObject({
      lineType: "discount",
      lineTypeBeforeNegativeAmount: null,
    });
    act(() => result.current.handleDiscountTargetChange(addedId, "item"));

    await act(async () => {
      await result.current.handleSubmitReview(false);
    });

    expect(mutation).toHaveBeenCalledTimes(1);
    const submitted = mutation.mock.calls[0][0].items.find(
      (item: { itemName: string }) => item.itemName === "追加行",
    );
    expect(submitted).toMatchObject({
      amountYen: -10,
      lineType: "discount",
      categoryId: "food",
      discountTarget: { itemId: "item" },
    });
    expect(submitted).not.toHaveProperty("itemId");
    expect(submitted).not.toHaveProperty("lineTypeBeforeNegativeAmount");
    expect(submitted).not.toHaveProperty("categoryIdBeforeNegativeAmount");
    expect(submitted).not.toHaveProperty("usesReceiptCategoryBeforeNegativeAmount");
    expect(submitted).not.toHaveProperty("discountTargetLinksBeforeNegativeAmount");
  });

  it("callback保存でも追加行の税確認値を送る", async () => {
    const onReviewSubmit = vi.fn().mockResolvedValue({ status: "needs_review", reviewReasons: [] });
    const { result } = renderHook(() =>
      useReviewDialog({
        initialReviewDrafts: { draft: savedGlobalChoiceDraft() },
        initialReviewDraftItems: { draft: [initialItem] },
        categories,
        onReviewSubmit,
      }),
    );
    act(() => result.current.handleOpenReview("draft"));
    act(() => result.current.handleAddReviewItem());
    const addedId = result.current.reviewItems.at(-1)!.id;
    act(() => {
      result.current.handleReviewItemChange(addedId, "itemName", "追加商品");
      result.current.handleReviewItemChange(addedId, "amountYen", "100");
      result.current.handleReviewItemChange(addedId, "categoryId", "food");
    });
    act(() => result.current.handleTaxRateChange(addedId, 10));
    act(() => result.current.handleAmountBasisChange(addedId, "tax_excluded"));

    await act(async () => {
      await result.current.handleSubmitReview(false);
    });

    expect(onReviewSubmit).toHaveBeenCalledExactlyOnceWith(
      "draft",
      expect.objectContaining({
        items: expect.arrayContaining([
          expect.objectContaining({
            itemName: "追加商品",
            confirmedTaxRatePercent: 10,
            confirmedAmountBasis: "tax_excluded",
          }),
        ]),
      }),
      false,
    );
  });
});
