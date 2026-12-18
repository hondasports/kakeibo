import { unprovenTargetReceipt } from "../../../../lib/domain/receipt/tax/fixtures/unprovenTargetReceipt";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useReviewFormState } from "./useReviewFormState";
import type {
  AiExpenseDraft,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import { RECEIPT_TAX_CHOICE_FIELDS } from "../../../../lib/domain/aiExpenseDrafts/receiptDataContract";

function item(id: string, rate: 8 | 10): ReviewItemValues {
  return {
    id,
    itemName: "商品",
    amountYen: "100",
    printedAmountYen: 100,
    categoryId: "cat",
    amountBasis: "tax_excluded",
    taxRatePercent: rate,
    taxResolutionStatus: "resolved",
  };
}

describe("明細削除後の税条件", () => {
  it("保存済み全体税選択を初期表示の明細へ適用しない", () => {
    const draft: AiExpenseDraft = {
      _id: "draft",
      status: "needs_review",
      documentType: "receipt",
      amountYen: 216,
      categoryId: "cat",
      reviewReasons: [],
      receiptTaxDecision: {
        priceTaxTreatment: "excluded",
        taxRateComposition: "rate8",
        resolutionStatus: "verified",
        resolutionSource: "user",
        evidence: [],
        reasons: [],
        candidates: [],
        taxAmount: { roundingMethod: "round", source: "estimated", estimatedTaxYen: 16 },
      },
      receiptUserOverride: {
        source: "user",
        updatedAt: 1,
        fields: Object.values(RECEIPT_TAX_CHOICE_FIELDS),
        values: {
          status: "needs_review",
          documentType: "receipt",
          amountYen: 216,
          confidence: {},
          warnings: [],
          reviewReasons: [],
          items: [],
        },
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
    const { result } = renderHook(() =>
      useReviewFormState({
        selectedReviewDraftId: draft._id,
        selectedReviewDraft: draft,
        localReviewItems: [
          { itemName: "商品", amountYen: 200, printedAmountYen: 200, categoryId: "cat" },
        ],
        selectedReviewDraftDetails: null,
      }),
    );
    expect(result.current.reviewForm).not.toHaveProperty("priceTaxTreatment");
    expect(result.current.reviewItems[0]).toMatchObject({
      normalizedAmountYen: 200,
      allocatedTaxYen: 0,
      taxAllocationStatus: "unallocated",
    });
  });

  it.each([8, 10] as const)("明細削除後に個別%d%%を保持する", (rate) => {
    const { result } = renderHook(() =>
      useReviewFormState({
        selectedReviewDraftId: null,
        selectedReviewDraft: null,
        localReviewItems: undefined,
        selectedReviewDraftDetails: null,
      }),
    );
    act(() => {
      result.current.setReviewForm((f) => ({
        ...f,
        amountYen: "216",
      }));
      result.current.setReviewItems([item("keep", rate), item("remove", 8)]);
    });
    act(() => result.current.handleRemoveReviewItem("remove"));
    expect(result.current.reviewItems).toHaveLength(1);
    expect(result.current.reviewItems[0].taxRatePercent).toBe(rate);
    if (rate === 8)
      expect(result.current.reviewItems[0]).toMatchObject({
        normalizedAmountYen: 100,
        allocatedTaxYen: 0,
        taxAllocationStatus: "unallocated",
      });
    else expect(result.current.reviewItems[0].taxAllocationStatus).toBe("unallocated");
  });
});

it("税内訳がない下書きでも割引先を変えると税込登録額を再計算する", () => {
  const draft: AiExpenseDraft = {
    _id: "draft",
    status: "needs_review",
    documentType: "receipt",
    amountYen: 121,
    categoryId: "cat",
    reviewReasons: [],
    taxSummaries: [],
  };
  const { result } = renderHook(() =>
    useReviewFormState({
      selectedReviewDraftId: draft._id,
      selectedReviewDraft: draft,
      selectedReviewDraftDetails: null,
      localReviewItems: [
        { ...item("first", 10), _id: "first", amountYen: 104, printedAmountYen: 104 },
        {
          ...item("discount", 10),
          _id: "discount",
          itemName: "割引",
          lineType: "discount",
          amountYen: -99,
          printedAmountYen: -99,
          discountTargetItemId: "first",
        },
        { ...item("second", 10), _id: "second", amountYen: 105, printedAmountYen: 105 },
      ],
    }),
  );
  const registrationAmounts = () =>
    result.current.reviewItems.map((row) => row.normalizedAmountYen);
  expect(registrationAmounts()).toEqual([115, -109, 115]);
  act(() => result.current.handleDiscountTargetChange("discount", "second"));
  expect(registrationAmounts()).toEqual([114, -109, 116]);
});

it("初期化と金額変更で構造分類の決済行を税額へ流用しない", () => {
  const input = unprovenTargetReceipt();
  Object.assign(input.rawObservationLines![1], {
    rawText: "カード決済 消費税額438円",
    amountYen: 438,
    amountText: "438円",
  });
  const draft: AiExpenseDraft = {
    _id: "draft",
    status: "needs_review",
    documentType: "receipt",
    amountYen: input.amountYen,
    categoryId: "cat",
    reviewReasons: [],
    taxSummaries: input.taxSummaries,
    rawObservation: { source: "ai_ocr", observedAt: 0, lines: input.rawObservationLines! },
    receiptInterpretation: {
      source: "ai",
      interpretedAt: 0,
      values: {
        status: "needs_review",
        documentType: "receipt",
        confidence: {},
        warnings: [],
        reviewReasons: [],
        items: [],
        receiptLineClassifications: [
          {
            sourceLineIndex: 1,
            status: "ambiguous",
            candidates: [
              { role: "tax", score: 0.5, evidence: [] },
              { role: "paymentMethodAmount", score: 0.5, evidence: [] },
            ],
          },
        ],
      },
    },
  };
  const { result } = renderHook(() =>
    useReviewFormState({
      selectedReviewDraftId: draft._id,
      selectedReviewDraft: draft,
      localReviewItems: input.items.map((item) => ({
        ...item,
        amountYen: item.printedAmountYen!,
        categoryId: "cat",
      })),
      selectedReviewDraftDetails: null,
    }),
  );
  const allocatedTax = () =>
    result.current.reviewItems.reduce((sum, item) => sum + (item.allocatedTaxYen ?? 0), 0);
  expect(allocatedTax()).toBe(437);
  act(() => result.current.handleReviewFieldChange("amountYen", "4810"));
  expect(allocatedTax()).toBe(437);
});

it("名前・行種別を変更した行だけ再確認を要求し、価格・カテゴリ変更では確認を保つ", () => {
  const { result } = renderHook(() =>
    useReviewFormState({
      selectedReviewDraftId: null,
      selectedReviewDraft: null,
      localReviewItems: undefined,
      selectedReviewDraftDetails: null,
    }),
  );
  act(() => {
    result.current.setReviewForm((f) => ({ ...f, amountYen: "200" }));
    result.current.setReviewItems([item("edit", 10), item("keep", 10)]);
  });
  act(() => result.current.handleReviewItemChange("edit", "itemName", "変更後"));
  expect(result.current.reviewItems[0].taxReviewReasons).toContain("item_identity_changed");
  expect(result.current.reviewItems[0].taxConfirmedFields).toEqual(["amountBasis"]);
  expect(result.current.reviewItems[1].taxReviewReasons ?? []).not.toContain(
    "item_identity_changed",
  );
  act(() => result.current.handleReviewItemChange("edit", "itemName", "さらに変更"));
  expect(result.current.reviewItems[0].confirmedTaxRatePercent).toBeUndefined();
  expect(result.current.reviewItems[0].taxConfirmedFields).toEqual(["amountBasis"]);
  act(() => result.current.handleReviewItemChange("keep", "amountYen", "120"));
  expect(result.current.reviewItems[1].taxConfirmedFields).toEqual([
    "amountBasis",
    "taxRatePercent",
  ]);
  act(() => result.current.handleReviewItemChange("keep", "categoryId", "cat2"));
  expect(result.current.reviewItems[1].taxConfirmedFields).toEqual([
    "amountBasis",
    "taxRatePercent",
  ]);
});

it("品名の変更で商品が割引行になったら、その商品を参照する対象とカテゴリを解除する", () => {
  const { result } = renderHook(() =>
    useReviewFormState({
      selectedReviewDraftId: null,
      selectedReviewDraft: null,
      localReviewItems: undefined,
      selectedReviewDraftDetails: null,
    }),
  );
  act(() =>
    result.current.setReviewItems([
      { id: "product", itemName: "商品", amountYen: "100", categoryId: "cat" },
      {
        id: "discount",
        itemName: "値引",
        lineType: "discount",
        amountYen: "-10",
        categoryId: "cat",
        discountTargetItemId: "product",
      },
    ]),
  );
  act(() => result.current.handleReviewItemChange("product", "itemName", "クーポン"));
  expect(result.current.reviewItems[1]).toMatchObject({
    categoryId: "",
    discountTargetItemId: undefined,
  });
});

describe("負額入力による割引行の切替", () => {
  function editableItem(overrides: Partial<ReviewItemValues> = {}): ReviewItemValues {
    return {
      id: "row",
      itemName: "商品",
      amountYen: "100",
      categoryId: "cat",
      usesReceiptCategory: true,
      ...overrides,
    };
  }

  function setupHook(items: ReviewItemValues[]) {
    const rendered = renderHook(() =>
      useReviewFormState({
        selectedReviewDraftId: null,
        selectedReviewDraft: null,
        localReviewItems: undefined,
        selectedReviewDraftDetails: null,
      }),
    );
    act(() => {
      rendered.result.current.setReviewForm((form) => ({
        ...form,
        amountYen: "100",
        categoryId: "cat",
      }));
      rendered.result.current.setReviewItems(items);
    });
    return rendered.result;
  }

  it.each([
    ["未設定", undefined],
    ["商品行", "item" as const],
  ])(
    "%sの行を負額にすると割引行へ変わり、正額へ戻すと元の行種別とカテゴリへ戻る",
    (_label, lineType) => {
      const result = setupHook([editableItem(lineType === undefined ? {} : { lineType })]);

      act(() => result.current.handleReviewItemChange("row", "amountYen", "-36"));

      expect(result.current.reviewItems[0]).toMatchObject({
        lineType: "discount",
        categoryId: "",
        usesReceiptCategory: false,
        discountTargetItemId: undefined,
      });
      expect(result.current.reviewItems[0].warnings ?? []).not.toContain(
        "negative_amount_line_type_uncertain",
      );

      act(() => result.current.handleReviewItemChange("row", "amountYen", "36"));

      if (lineType === undefined) {
        expect(result.current.reviewItems[0].lineType).toBeUndefined();
      } else {
        expect(result.current.reviewItems[0].lineType).toBe(lineType);
      }
      expect(result.current.reviewItems[0]).toMatchObject({
        categoryId: "cat",
        usesReceiptCategory: true,
        discountTargetItemId: undefined,
      });
    },
  );

  it.each(["unknown", "promotion_adjustment", "discount"] as const)(
    "%s行は負額でも行種別を自動で変えない",
    (lineType) => {
      const result = setupHook([editableItem({ lineType })]);

      act(() => result.current.handleReviewItemChange("row", "amountYen", "-36"));

      expect(result.current.reviewItems[0].lineType).toBe(lineType);
    },
  );

  it("負額行の種類を手で選んだあとは、正額へ戻しても符号で行種別を戻さない", () => {
    const result = setupHook([editableItem()]);
    act(() => result.current.handleReviewItemChange("row", "amountYen", "-36"));
    expect(result.current.reviewItems[0].lineType).toBe("discount");

    act(() => result.current.handleReviewItemChange("row", "lineType", "promotion_adjustment"));
    act(() => result.current.handleReviewItemChange("row", "amountYen", "36"));

    expect(result.current.reviewItems[0].lineType).toBe("promotion_adjustment");
  });

  it("負額で自動的に割引行へ変わったときは税率確認だけを外し、表示価格の確認を保つ", () => {
    const result = setupHook([
      editableItem({
        printedAmountYen: 100,
        amountBasis: "tax_excluded",
        taxRatePercent: 10,
        taxAllocationStatus: "allocated",
        taxResolutionStatus: "resolved",
        taxResolutionSource: "item_explicit",
        taxConfirmedFields: ["amountBasis", "taxRatePercent"],
      }),
    ]);

    act(() => result.current.handleReviewItemChange("row", "amountYen", "-36"));

    expect(result.current.reviewItems[0]).toMatchObject({
      lineType: "discount",
      amountBasis: "tax_excluded",
      taxConfirmedFields: ["amountBasis"],
      confirmedTaxRatePercent: undefined,
    });
    expect(result.current.reviewItems[0].taxReviewReasons).toContain("item_identity_changed");
  });

  it("手で選んだ明細カテゴリは、負額の自動切替を正額へ戻したときも元の扱いへ戻る", () => {
    const result = setupHook([
      editableItem({ categoryId: "manual-category", usesReceiptCategory: false }),
    ]);

    act(() => result.current.handleReviewItemChange("row", "amountYen", "-36"));
    expect(result.current.reviewItems[0]).toMatchObject({
      lineType: "discount",
      categoryId: "",
      usesReceiptCategory: false,
    });

    act(() => result.current.handleReviewItemChange("row", "amountYen", "36"));

    expect(result.current.reviewItems[0]).toMatchObject({
      categoryId: "manual-category",
      usesReceiptCategory: false,
    });
    expect(result.current.reviewItems[0].lineType).toBeUndefined();
  });

  it("レシートカテゴリを使う行は、負額から正額へ戻すとき現在のレシートカテゴリへ追随する", () => {
    const result = setupHook([editableItem({ categoryId: "cat", usesReceiptCategory: true })]);

    act(() => result.current.handleReviewItemChange("row", "amountYen", "-36"));
    act(() => result.current.handleReviewFieldChange("categoryId", "cat2"));
    act(() => result.current.handleReviewItemChange("row", "amountYen", "36"));

    expect(result.current.reviewItems[0]).toMatchObject({
      categoryId: "cat2",
      usesReceiptCategory: true,
    });
    expect(result.current.reviewItems[0].lineType).toBeUndefined();
  });

  it("未分類の行は、負額の自動切替を正額へ戻しても未分類のまま戻る", () => {
    const result = setupHook([editableItem({ categoryId: "", usesReceiptCategory: false })]);

    act(() => result.current.handleReviewItemChange("row", "amountYen", "-36"));
    act(() => result.current.handleReviewItemChange("row", "amountYen", "36"));

    expect(result.current.reviewItems[0]).toMatchObject({
      categoryId: "",
      usesReceiptCategory: false,
    });
    expect(result.current.reviewItems[0].lineType).toBeUndefined();
  });

  it("割引対象の商品行を負額経由で正額へ戻したとき、既存の割引対象リンクを失わない", () => {
    const result = setupHook([
      editableItem({
        id: "product",
        categoryId: "food",
        usesReceiptCategory: false,
      }),
      editableItem({
        id: "discount",
        itemName: "クーポン",
        lineType: "discount",
        amountYen: "-10",
        categoryId: "food",
        usesReceiptCategory: false,
        discountTargetItemId: "product",
      }),
    ]);

    act(() => result.current.handleReviewItemChange("product", "amountYen", "-50"));
    expect(result.current.reviewItems[1]).toMatchObject({
      categoryId: "",
      discountTargetItemId: undefined,
    });

    act(() => result.current.handleReviewItemChange("product", "amountYen", "100"));

    expect(result.current.reviewItems[0].lineType).toBeUndefined();
    expect(result.current.reviewItems[1]).toMatchObject({
      discountTargetItemId: "product",
      categoryId: "food",
    });
  });

  it("負額中に商品名が割引名になった行を正額へ戻しても、割引対象リンクを復活しない", () => {
    const result = setupHook([
      editableItem({
        id: "product",
        itemName: "商品",
        categoryId: "food",
        usesReceiptCategory: false,
      }),
      editableItem({
        id: "discount",
        itemName: "クーポン",
        lineType: "discount",
        amountYen: "-10",
        categoryId: "food",
        usesReceiptCategory: false,
        discountTargetItemId: "product",
      }),
    ]);

    act(() => result.current.handleReviewItemChange("product", "amountYen", "-50"));
    act(() => result.current.handleReviewItemChange("product", "itemName", "クーポン"));
    act(() => result.current.handleReviewItemChange("product", "amountYen", "100"));

    expect(result.current.reviewItems[0]).toMatchObject({
      itemName: "クーポン",
      lineType: undefined,
    });
    expect(result.current.reviewItems[1]).toMatchObject({
      categoryId: "",
      discountTargetItemId: undefined,
    });
  });

  it("商品行の負額中に割引対象を明示的に解除したときは、正額へ戻しても解除を保持する", () => {
    const result = setupHook([
      editableItem({
        id: "product",
        categoryId: "food",
        usesReceiptCategory: false,
      }),
      editableItem({
        id: "discount",
        itemName: "クーポン",
        lineType: "discount",
        amountYen: "-10",
        categoryId: "food",
        usesReceiptCategory: false,
        discountTargetItemId: "product",
      }),
    ]);

    act(() => result.current.handleReviewItemChange("product", "amountYen", "-50"));
    act(() => result.current.handleDiscountTargetChange("discount", ""));
    expect(result.current.reviewItems[1]).toMatchObject({
      categoryId: "",
      discountTargetItemId: undefined,
    });

    act(() => result.current.handleReviewItemChange("product", "amountYen", "100"));

    expect(result.current.reviewItems[1]).toMatchObject({
      categoryId: "",
      discountTargetItemId: undefined,
    });
  });
});
