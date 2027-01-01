import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import type { ReviewItemValues } from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import { interpretReceiptTax } from "../../../../lib/domain/receipt/tax/interpretReceiptTax";
import { ReviewItemCard } from "./ReviewItemCard";

const categories = [
  { _id: "cat-1", name: "食費", color: "#ff0000" },
  { _id: "cat-2", name: "日用品", color: "#00ff00" },
];

const categoryNamesById = new Map(categories.map((c) => [c._id, c.name]));

function makeItem(overrides: Partial<ReviewItemValues> = {}): ReviewItemValues {
  return {
    id: "item-1",
    itemName: "おにぎり",
    amountYen: "100",
    categoryId: "cat-1",
    usesReceiptCategory: false,
    ...overrides,
  };
}

/** 下書きに保存済みの明細。 */
function makePersistedItem(overrides: Partial<ReviewItemValues> = {}): ReviewItemValues {
  return makeItem({ persistedItemId: "persisted-item-1", ...overrides });
}

type ReviewItemCardProps = Parameters<typeof ReviewItemCard>[0];

/**
 * 本番の呼び出し元（ReviewDialogItemsSectionParts.tsx）と同じ props で描画する。
 * embedded・inlineTaxEditing・enableItemTaxEditing は常に true とする。
 */
function renderCard(props: Partial<ReviewItemCardProps>) {
  const item = props.item ?? makeItem();
  const base: ReviewItemCardProps = {
    embedded: true,
    item,
    index: 0,
    categories,
    categoryNamesById,
    productItems: [item],
    selectedReviewDraft: null,
    isCategorySplit: false,
    isExpanded: false,
    taxUpdatingItemId: null,
    disabled: false,
    enableItemTaxEditing: true,
    inlineTaxEditing: true,
    taxModelActive: true,
    onAmountBasisChange: vi.fn(),
    onItemChange: vi.fn(),
    onRemoveItem: vi.fn(),
    onAssignCategoryToItems: vi.fn(),
    onDiscountTargetChange: vi.fn(),
    onTaxRateChange: vi.fn(),
    onConfirmItemTax: vi.fn(),
    onToggleDetail: vi.fn(),
  };
  return renderWithProviders(<ReviewItemCard {...base} {...props} item={item} />);
}

describe("ReviewItemCard", () => {
  it("税設定の確認中は確認ボタンを無効にする", () => {
    renderCard({
      item: makePersistedItem({
        taxRatePercent: 8,
        amountBasis: "tax_included",
        taxResolutionStatus: "unresolved",
      }),
      taxUpdatingItemId: "item-1",
      onConfirmItemTax: vi.fn(),
    });
    expect(screen.getByRole("button", { name: "この税設定を確認する" })).toBeDisabled();
  });
  it.each([
    { taxRatePercent: null, amountBasis: "tax_included" as const },
    { taxRatePercent: 8 as const, amountBasis: "unknown" as const },
    {
      taxRatePercent: 8 as const,
      amountBasis: "tax_included" as const,
      taxResolutionStatus: "resolved" as const,
      taxResolutionSource: "item_explicit" as const,
    },
  ])("不足または確認済みの税設定は確認ボタンを出さない: %j", (fields) => {
    renderCard({
      item: makePersistedItem({ taxResolutionStatus: "unresolved", ...fields }),
      onConfirmItemTax: vi.fn(),
    });
    expect(screen.queryByRole("button", { name: "この税設定を確認する" })).not.toBeInTheDocument();
  });
  it("未配分では税込登録額を使うという補足を表示しない", () => {
    renderCard({
      item: makeItem({
        amountBasis: "tax_excluded",
        taxRatePercent: 8,
        taxResolutionStatus: "resolved",
        normalizedAmountYen: 100,
        taxAllocationStatus: "unallocated",
      }),
    });
    expect(
      screen.queryByText("税抜の印字額です。登録は下の税込額を使います"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("登録額（税込）：未確定")).toBeInTheDocument();
  });
  it("明細名と金額を表示する", () => {
    renderCard({});
    expect(screen.getByDisplayValue("おにぎり")).toBeInTheDocument();
    expect(screen.getByDisplayValue("100")).toBeInTheDocument();
  });

  it("明細名を変更すると onItemChange が呼ばれる", () => {
    const onItemChange = vi.fn();
    renderCard({ onItemChange });
    const input = screen.getByDisplayValue("おにぎり");
    fireEvent.change(input, { target: { value: "お寿司" } });
    expect(onItemChange).toHaveBeenCalledWith("item-1", "itemName", "お寿司");
  });

  it("金額を変更すると onItemChange が呼ばれる", () => {
    const onItemChange = vi.fn();
    renderCard({ onItemChange });
    const input = screen.getByDisplayValue("100");
    fireEvent.change(input, { target: { value: "200" } });
    expect(onItemChange).toHaveBeenCalledWith("item-1", "amountYen", "200");
  });

  it("名前が空の追加行では金額にマイナスを入力でき、入力補助と文字キーボードを使う", () => {
    const onItemChange = vi.fn();
    renderCard({
      item: makeItem({ itemName: "", amountYen: "" }),
      onItemChange,
    });
    const input = screen.getByRole("textbox", { name: "レシートの金額" });

    fireEvent.change(input, { target: { value: "-36" } });

    expect(onItemChange).toHaveBeenCalledWith("item-1", "amountYen", "-36");
    expect(screen.getByText("割引額はマイナスで入力")).toBeInTheDocument();
    expect(input).toHaveAttribute("inputmode", "text");
  });

  it("保存前の商品行でも税抜登録額があるときは登録額の補足を優先する", () => {
    renderCard({
      item: makeItem({
        amountBasis: "tax_excluded",
        taxRatePercent: 10,
        taxAllocationStatus: "allocated",
        taxResolutionStatus: "resolved",
        taxResolutionSource: "item_explicit",
        normalizedAmountYen: 110,
      }),
    });

    expect(screen.getByText("税抜の印字額です。登録は下の税込額を使います")).toBeInTheDocument();
    expect(screen.queryByText("割引額はマイナスで入力")).not.toBeInTheDocument();
  });

  it("不確実な負額行は行種別を選んで解決できる", async () => {
    const user = userEvent.setup();
    const onItemChange = vi.fn();
    renderCard({
      item: makeItem({
        itemName: "M002 玉ねぎ3玉",
        amountYen: "-16",
        lineType: "unknown",
        warnings: ["negative_amount_line_type_uncertain"],
      }),
      onItemChange,
    });

    expect(screen.getByText("負の金額の行種別を確認してください。")).toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "この負額行の種類" }));
    await user.click(screen.getByRole("option", { name: "販促・よりどり調整" }));
    expect(onItemChange).toHaveBeenCalledWith("item-1", "lineType", "promotion_adjustment");
  });

  it("削除ボタンを押すと onRemoveItem が呼ばれる", async () => {
    const user = userEvent.setup();
    const onRemoveItem = vi.fn();
    renderCard({ onRemoveItem });
    await user.click(screen.getByLabelText("おにぎりを削除"));
    expect(onRemoveItem).toHaveBeenCalledWith("item-1");
  });

  it("詳細を開くボタンを押すと onToggleDetail が呼ばれる", async () => {
    const user = userEvent.setup();
    const onToggleDetail = vi.fn();
    renderCard({ onToggleDetail });
    await user.click(screen.getByRole("button", { name: "詳細（通常は不要）" }));
    expect(onToggleDetail).toHaveBeenCalled();
  });

  it("未分類の場合は警告チップを表示する", () => {
    renderCard({ item: makeItem({ categoryId: "" }) });
    expect(screen.getByText("未分類")).toBeInTheDocument();
  });

  it("低信頼度の場合は警告チップを表示する", () => {
    renderCard({
      item: makeItem({
        confidence: { itemName: 0.5, amountYen: 0.9, categoryId: 0.9, categoryName: 0.9 },
      }),
    });
    expect(screen.getByText("低信頼度")).toBeInTheDocument();
  });

  it("税が未解決の場合は税率選択を表示する", () => {
    renderCard({
      item: makePersistedItem({
        taxResolutionStatus: "unresolved",
        taxRatePercent: null,
        amountBasis: "unknown",
      }),
      isExpanded: true,
    });
    expect(screen.getByRole("combobox", { name: "おにぎりの税率" })).toBeInTheDocument();
  });

  it("税率を変更すると onTaxRateChange が呼ばれる", async () => {
    const user = userEvent.setup();
    const onTaxRateChange = vi.fn();
    renderCard({
      item: makePersistedItem({
        taxResolutionStatus: "unresolved",
        taxRatePercent: null,
        amountBasis: "unknown",
      }),
      isExpanded: true,
      onTaxRateChange,
    });
    await user.click(screen.getByRole("combobox", { name: "おにぎりの税率" }));
    await user.click(screen.getByRole("option", { name: "8%" }));
    expect(onTaxRateChange).toHaveBeenCalledWith("item-1", 8);
  });

  it("税が解決済みで税抜の場合は登録額を表示する", () => {
    renderCard({
      item: makeItem({
        taxResolutionStatus: "resolved",
        taxAllocationStatus: "allocated",
        taxResolutionSource: "item_explicit",
        taxRatePercent: 10,
        amountBasis: "tax_excluded",
        normalizedAmountYen: 110,
      }),
    });
    expect(screen.getByText("登録額: 110円（税込）")).toBeInTheDocument();
    expect(screen.getAllByText("税率 10%").length).toBeGreaterThanOrEqual(1);
  });

  it("まだ保存していない明細でも、税が未解決なら税率選択を表示する", () => {
    renderCard({
      item: makeItem({
        taxResolutionStatus: "unresolved",
        taxRatePercent: null,
        amountBasis: "unknown",
      }),
      isExpanded: true,
    });
    expect(screen.getByRole("combobox", { name: "おにぎりの税率" })).toBeInTheDocument();
  });

  it("未知の警告キーは汎用の文言で表示する", () => {
    renderCard({ item: makeItem({ warnings: ["amount_mismatch"] }) });
    expect(screen.getByText("金額を確認してください。")).toBeInTheDocument();
  });

  it("税解釈が生成した未確定の警告は具体的な文言で表示する", () => {
    const { warnings } = interpretReceiptTax({
      amountYen: 100,
      receiptTotalSource: "explicit_label",
      receiptTotalConfidence: 0.99,
      items: [
        {
          itemName: "おにぎり",
          printedAmountYen: 100,
          taxRatePercent: null,
          amountBasis: "unknown",
          markers: [],
          warnings: [],
        },
      ],
      taxSummaries: [],
    });
    renderCard({ item: makeItem({ warnings }) });

    expect(
      screen.getByText("税率が未確定の明細があります。 / 税込・税抜が未確定の明細があります。"),
    ).toBeInTheDocument();
    expect(screen.queryByText("金額を確認してください。")).not.toBeInTheDocument();
  });

  it("非展開時は税詳細を非表示にする", () => {
    renderCard({
      item: makeItem({
        taxResolutionStatus: "unresolved",
        taxRatePercent: null,
        amountBasis: "unknown",
      }),
      isExpanded: false,
    });
    expect(screen.getByLabelText("おにぎりの税詳細")).not.toBeVisible();
  });

  it("展開時は税詳細を表示する", () => {
    renderCard({
      item: makeItem({
        taxResolutionStatus: "unresolved",
        taxRatePercent: null,
        amountBasis: "unknown",
      }),
      isExpanded: true,
    });
    expect(screen.getByLabelText("おにぎりの税詳細")).toBeVisible();
  });
});

it("表示済みの税率と価格区分も選び直して明示確認できる", async () => {
  const user = userEvent.setup();
  const onTaxRateChange = vi.fn();
  const onAmountBasisChange = vi.fn();
  renderCard({
    item: makePersistedItem({
      amountBasis: "tax_included",
      taxRatePercent: 10,
      taxResolutionStatus: "unresolved",
    }),
    onTaxRateChange,
    onAmountBasisChange,
  });
  await user.click(screen.getByRole("combobox", { name: "おにぎりの税率" }));
  await user.click(screen.getByRole("option", { name: "10%" }));
  expect(onTaxRateChange).toHaveBeenCalledExactlyOnceWith("item-1", 10);
  await user.click(screen.getByRole("combobox", { name: "おにぎりの表示価格" }));
  await user.click(screen.getByRole("option", { name: "税込" }));
  expect(onAmountBasisChange).toHaveBeenCalledExactlyOnceWith("item-1", "tax_included");
});

it("保存済みの明細では、税の変更がその都度下書きへ保存される旨を税項目の近くに示す", () => {
  renderCard({ item: makePersistedItem() });
  expect(
    screen.getByText("税率・税込／税抜の変更は、その都度下書きに保存されます"),
  ).toBeInTheDocument();
});

it("まだ保存していない明細では、税設定が下書き保存時に保存される旨を示す", () => {
  renderCard({});
  expect(screen.getByText("税率・税込／税抜は「下書きを保存」で保存されます")).toBeInTheDocument();
  expect(
    screen.queryByText("税率・税込／税抜の変更は、その都度下書きに保存されます"),
  ).not.toBeInTheDocument();
});

it("負額の行種別確認で税価格区分を変更しない", async () => {
  const user = userEvent.setup();
  const onAmountBasisChange = vi.fn();
  renderCard({
    item: makeItem({ amountYen: "-10", lineType: "unknown", amountBasis: "unknown" }),
    onAmountBasisChange,
  });
  await user.click(screen.getByRole("combobox", { name: "この負額行の種類" }));
  await user.click(screen.getByRole("option", { name: "判定できない（要確認）" }));
  expect(onAmountBasisChange).not.toHaveBeenCalled();
});
