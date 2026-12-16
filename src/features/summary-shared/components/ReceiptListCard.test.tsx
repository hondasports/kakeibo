import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { findEmotionClassName } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import type { ReceiptItem } from "../types/types";
import { ReceiptListCard } from "./ReceiptListCard";

const receipts: ReceiptItem[] = Array.from({ length: 7 }, (_, index) => ({
  _id: `entry-${index}`,
  date: `2026-06-${String(21 - index).padStart(2, "0")}`,
  shopName: `店舗${index + 1}`,
  amountYen: 1_000 + index,
  categoryId: "food",
  categoryName: "食費",
  categoryColor: "#f97316",
  recordType: "expenseEntry",
}));

// 本番の呼び出し元（WeeklySummaryPanel・MonthlySummarySectionParts・ExpenseSearchHistoryLists）と同じく surface="flat" で描画する。
describe("ReceiptListCard", () => {
  it("初期表示を5件に制限し残件数を示して全件展開する", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ReceiptListCard surface="flat" count={7} isLoading={false} receipts={receipts} />,
    );

    expect(screen.getAllByTestId("receipt-row")).toHaveLength(5);
    const showMore = screen.getByRole("button", { name: "さらに2件を見る" });
    expect(showMore).toHaveAttribute("aria-expanded", "false");
    await user.click(showMore);

    expect(screen.getAllByTestId("receipt-row")).toHaveLength(7);
    expect(screen.queryByRole("button", { name: "さらに2件を見る" })).not.toBeInTheDocument();
    const collapse = screen.getByRole("button", { name: "閉じる" });
    expect(collapse).toHaveAttribute("aria-expanded", "true");
    await user.click(collapse);
    expect(screen.getAllByTestId("receipt-row")).toHaveLength(5);
  });

  it("maxVisibleGroupsを指定すると初期表示件数を変えられる", () => {
    renderWithProviders(
      <ReceiptListCard
        surface="flat"
        count={7}
        isLoading={false}
        maxVisibleGroups={Number.POSITIVE_INFINITY}
        receipts={receipts}
      />,
    );

    expect(screen.getAllByTestId("receipt-row")).toHaveLength(7);
    expect(screen.queryByRole("button", { name: /さらに/ })).not.toBeInTheDocument();
  });

  it("focusTargetがなければ行をフォーカス対象にしない", () => {
    renderWithProviders(
      <ReceiptListCard
        surface="flat"
        count={1}
        isLoading={false}
        receipts={receipts.slice(0, 1)}
      />,
    );

    const row = screen.getByTestId("receipt-row");
    expect(row).not.toHaveClass("receipt-row--focus-target");
    expect(row).not.toHaveAttribute("tabindex");
  });

  it("読込中は既存データの全件展開ボタンを表示しない", () => {
    renderWithProviders(<ReceiptListCard surface="flat" count={7} isLoading receipts={receipts} />);

    expect(screen.queryByRole("button", { name: "さらに2件を見る" })).not.toBeInTheDocument();
  });

  it("週次サマリーへの導線だけを渡した一覧は、日付をリンクにして操作列を出さない", () => {
    renderWithProviders(
      <MemoryRouter>
        <ReceiptListCard
          surface="flat"
          count={1}
          dateFormat="yearMonthDay"
          isLoading={false}
          receipts={[receipts[0]]}
          weekSummaryPath={(date) => `/weeks/for/${date}`}
        />
      </MemoryRouter>,
    );

    const table = screen.getByRole("table");
    expect(table).toHaveClass("receipt-list--no-actions");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["日付", "店名・内訳", "金額（円）"]);
    expect(
      within(table).getByRole("link", { name: "店舗1（2026/6/21）が属する週のサマリーを見る" }),
    ).toHaveAttribute("href", "/weeks/for/2026-06-21");
  });

  it("PC一覧用の列見出しを提供する", () => {
    renderWithProviders(
      <ReceiptListCard
        surface="flat"
        count={1}
        isLoading={false}
        onDeleteReceipt={vi.fn()}
        onEditReceipt={vi.fn()}
        receipts={receipts.slice(0, 1)}
      />,
    );

    for (const label of ["日付", "店名・内訳", "金額（円）", "操作"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.queryByRole("columnheader", { name: "メモ" })).not.toBeInTheDocument();
    expect(screen.queryByText("カテゴリ")).not.toBeInTheDocument();
  });

  it("編集・削除を渡さないときは「操作」の見出しと列を出さない", () => {
    const item = { ...receipts[0], itemName: "牛乳", receiptTotalAmountYen: 1200 };
    renderWithProviders(
      <ReceiptListCard surface="flat" count={1} isLoading={false} receipts={[item]} />,
    );

    const table = screen.getByRole("table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((header) => header.textContent);
    expect(headers).toEqual(["日付", "店名・内訳", "金額（円）"]);
    expect(screen.queryByText("操作")).not.toBeInTheDocument();
    for (const row of within(table).getAllByRole("row").slice(1)) {
      const cells = within(row)
        .getAllByRole("cell", { hidden: true })
        .filter((cell) => !cell.classList.contains("receipt-row-actions"));
      expect(cells).toHaveLength(headers.length);
    }
  });

  it("編集・削除を渡すときは「操作」の見出しと列を出す", () => {
    const item = { ...receipts[0], itemName: "牛乳", receiptTotalAmountYen: 1200 };
    renderWithProviders(
      <ReceiptListCard
        surface="flat"
        count={1}
        isLoading={false}
        onDeleteReceipt={vi.fn()}
        onEditReceipt={vi.fn()}
        receipts={[item]}
      />,
    );

    const table = screen.getByRole("table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((header) => header.textContent);
    expect(headers).toEqual(["日付", "店名・内訳", "金額（円）", "操作"]);
    for (const row of within(table).getAllByRole("row").slice(1)) {
      expect(within(row).getAllByRole("cell", { hidden: true })).toHaveLength(headers.length);
    }
  });

  it.each([false, true])(
    "見出しと親行・明細行のセル数が一致する（選択可能: %s）",
    (selectionEnabled) => {
      const item = { ...receipts[0], itemName: "牛乳", receiptTotalAmountYen: 1200 };
      renderWithProviders(
        <ReceiptListCard
          surface="flat"
          count={1}
          isLoading={false}
          receipts={[item]}
          selectionEnabled={selectionEnabled}
        />,
      );
      const table = screen.getByRole("table");
      const rows = within(table).getAllByRole("row");
      const columns = within(rows[0]).getAllByRole("columnheader").length;
      for (const row of rows.slice(1)) {
        const cells = within(row)
          .getAllByRole("cell", { hidden: true })
          .filter((cell) => !cell.classList.contains("receipt-row-actions"));
        expect(cells).toHaveLength(columns);
      }
    },
  );

  it("同じレシートの明細を店舗ごとにまとめ、明細のカテゴリーを表示する", () => {
    const groupedReceipts: ReceiptItem[] = [
      {
        ...receipts[0],
        _id: "item-food",
        itemName: "食料品",
        receiptGroupId: "sourceDocument-1",
        receiptShopName: "スーパー北浜",
        receiptTotalAmountYen: 3000,
        categoryName: "食費",
      },
      {
        ...receipts[0],
        _id: "item-daily",
        itemName: "洗剤",
        receiptGroupId: "sourceDocument-1",
        receiptShopName: "スーパー北浜",
        receiptTotalAmountYen: 3000,
        categoryName: "日用品",
      },
    ];

    renderWithProviders(
      <ReceiptListCard surface="flat" count={2} isLoading={false} receipts={groupedReceipts} />,
    );

    expect(screen.getByText("支出一覧（1件）")).toBeInTheDocument();
    expect(screen.getByText("スーパー北浜")).toBeInTheDocument();
    expect(screen.queryByText(/内訳:/)).not.toBeInTheDocument();
    expect(screen.getByTitle("食料品")).toBeInTheDocument();
    expect(screen.getByTitle("洗剤")).toBeInTheDocument();
    expect(screen.getByText("食費")).toBeInTheDocument();
    expect(screen.getByText("日用品")).toBeInTheDocument();
    expect(screen.getAllByTestId("receipt-row")).toHaveLength(2);
    expect(screen.getByText("3,000円")).toBeInTheDocument();
    expect(screen.getByTestId("receipt-group")).toBeInTheDocument();
  });

  it("金額が一致する単一明細を1行にまとめて明細を操作する", async () => {
    const user = userEvent.setup();
    const item = {
      ...receipts[0],
      type: "expense" as const,
      itemName: "長い品名、牛乳、パン",
      receiptShopName: "スーパー北浜",
      receiptTotalAmountYen: 1000,
    };
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const onToggleSelection = vi.fn();
    renderWithProviders(
      <ReceiptListCard
        surface="flat"
        count={1}
        isLoading={false}
        receipts={[item]}
        selectionEnabled
        onEditReceipt={onEdit}
        onDeleteReceipt={onDelete}
        onToggleSelection={onToggleSelection}
      />,
    );
    expect(screen.getAllByTestId("receipt-row")).toHaveLength(1);
    expect(within(screen.getByTestId("receipt-row")).getAllByRole("cell")).toHaveLength(5);
    expect(screen.getByText("スーパー北浜")).toBeInTheDocument();
    expect(screen.getByTitle(item.itemName)).toHaveTextContent(item.itemName);
    expect(screen.getAllByText("1,000円")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "スーパー北浜（6/21）を編集" }));
    await user.click(screen.getByRole("button", { name: "スーパー北浜（6/21）のその他の操作" }));
    await user.click(screen.getByRole("menuitem", { name: "スーパー北浜（6/21）を削除" }));
    await user.click(screen.getByRole("checkbox", { name: "スーパー北浜（6/21）を選択" }));
    expect(onEdit).toHaveBeenCalledWith(item);
    expect(onDelete).toHaveBeenCalledWith(item);
    expect(onToggleSelection).toHaveBeenCalledWith(item, true);
  });

  it.each([1000, 1200])(
    "合計だけで保存した行は店名とChipを折り返し可能な領域に置く（合計: %s）",
    (total) => {
      const item = {
        ...receipts[0],
        itemName: "牛乳",
        receiptShopName: "長い店舗名",
        receiptTotalAmountYen: total,
        registrationMode: "totalOnly" as const,
      };
      renderWithProviders(
        <ReceiptListCard
          surface="flat"
          count={1}
          isLoading={false}
          receipts={[item]}
          selectionEnabled
        />,
      );
      const identity = screen.getByText("長い店舗名").closest(".receipt-row-identity");
      expect(identity).toContainElement(screen.getByText("合計だけで保存"));
      expect(identity).toContainElement(screen.getByText("支出"));
      expect(identity?.closest('[role="cell"]')).toBeInTheDocument();
    },
  );

  it("店名と同じ品名の単一明細は重複表示せず、メモと操作を残す", () => {
    const item = {
      ...receipts[0],
      shopName: "スーパー北浜",
      itemName: "  スーパー北浜  ",
      receiptShopName: "スーパー北浜",
      receiptTotalAmountYen: 1000,
      memo: "メモ本文",
    };
    renderWithProviders(
      <ReceiptListCard
        surface="flat"
        count={1}
        isLoading={false}
        receipts={[item]}
        selectionEnabled
        onEditReceipt={vi.fn()}
        onDeleteReceipt={vi.fn()}
        onToggleSelection={vi.fn()}
      />,
    );
    expect(screen.getAllByText("スーパー北浜")).toHaveLength(1);
    expect(screen.queryByTestId("item-expandable-text")).not.toBeInTheDocument();
    expect(screen.getByText("食費")).toBeInTheDocument();
    expect(screen.getByTestId("memo-expandable-content")).toHaveTextContent("メモ本文");
    expect(screen.getByRole("button", { name: "スーパー北浜（6/21）を編集" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "スーパー北浜（6/21）のその他の操作" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "スーパー北浜（6/21）を選択" }),
    ).toBeInTheDocument();
  });

  it("店名と同じ品名でも金額が異なれば明細行に表示する", () => {
    const item = { ...receipts[0], itemName: "店舗1", receiptTotalAmountYen: 1200 };
    renderWithProviders(
      <ReceiptListCard surface="flat" count={1} isLoading={false} receipts={[item]} />,
    );
    expect(screen.getByTestId("item-expandable-content")).toHaveTextContent("店舗1");
  });

  it("単一明細でも金額が異なれば親行と明細行を表示する", () => {
    const item = { ...receipts[0], itemName: "牛乳", receiptTotalAmountYen: 1200 };
    renderWithProviders(
      <ReceiptListCard surface="flat" count={1} isLoading={false} receipts={[item]} />,
    );
    expect(screen.getByTestId("receipt-group")).toBeInTheDocument();
    expect(screen.getByText("1,200円")).toBeInTheDocument();
    expect(screen.getByText("1,000円")).toBeInTheDocument();
    expect(screen.queryByText(/内訳:/)).not.toBeInTheDocument();
  });

  it("内訳のない単一支出は従来どおりカテゴリー付きで1行表示する", () => {
    renderWithProviders(
      <ReceiptListCard
        surface="flat"
        count={1}
        isLoading={false}
        receipts={receipts.slice(0, 1)}
      />,
    );

    expect(screen.getAllByTestId("receipt-row")).toHaveLength(1);
    expect(screen.queryByTestId("receipt-group")).not.toBeInTheDocument();
    expect(screen.getByText("食費")).toBeInTheDocument();
    expect(screen.getByText("店舗1")).toBeInTheDocument();
  });

  it("選択UIはopt-inで、選択中だけ一括操作を出す", async () => {
    const user = userEvent.setup();
    const onToggleSelection = vi.fn();
    const onBulkChangeCategory = vi.fn();

    const { rerender } = renderWithProviders(
      <ReceiptListCard
        surface="flat"
        count={1}
        isLoading={false}
        receipts={receipts.slice(0, 1)}
      />,
    );
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "カテゴリを変更" })).not.toBeInTheDocument();

    rerender(
      <ReceiptListCard
        surface="flat"
        count={1}
        isLoading={false}
        receipts={receipts.slice(0, 1)}
        selectedCount={1}
        selectionEnabled
        isSelected={() => true}
        onBulkChangeCategory={onBulkChangeCategory}
        onToggleSelection={onToggleSelection}
      />,
    );

    expect(screen.getByRole("checkbox", { name: /店舗1.*を選択/ })).toBeInTheDocument();
    expect(screen.getByText("明細1件を選択中")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "カテゴリを変更" }));
    expect(onBulkChangeCategory).toHaveBeenCalledTimes(1);
  });

  it("同じ日付では後から取得した支出を先に表示する", () => {
    const sameDayReceipts = receipts.map((receipt) => ({ ...receipt, date: "2026-06-21" }));
    renderWithProviders(
      <ReceiptListCard surface="flat" count={7} isLoading={false} receipts={sameDayReceipts} />,
    );

    expect(screen.getByText("店舗7")).toBeInTheDocument();
    expect(screen.getByText("店舗3")).toBeInTheDocument();
    expect(screen.queryByText("店舗2")).not.toBeInTheDocument();
    expect(screen.queryByText("店舗1")).not.toBeInTheDocument();
  });

  it("dateFormatを指定した一覧だけ年つき列幅のクラスを付ける", () => {
    const { unmount } = renderWithProviders(
      <ReceiptListCard
        surface="flat"
        count={1}
        dateFormat="yearMonthDay"
        isLoading={false}
        receipts={receipts.slice(0, 1)}
      />,
    );
    expect(screen.getByRole("table")).toHaveClass("receipt-list--with-year");
    unmount();

    renderWithProviders(
      <ReceiptListCard
        surface="flat"
        count={1}
        isLoading={false}
        receipts={receipts.slice(0, 1)}
      />,
    );
    expect(screen.getByRole("table")).not.toHaveClass("receipt-list--with-year");
  });

  // 本番の呼び出し元（週次・月次・履歴検索）はすべて surface="flat" を渡す。ここでは既定値の互換だけを確かめる。
  it("surfaceを渡さない既定ではPaperのpanel構造を維持する", () => {
    const { container } = renderWithProviders(
      <ReceiptListCard count={1} isLoading={false} receipts={receipts.slice(0, 1)} />,
    );

    const root = container.firstElementChild;
    expect(root).toHaveClass("paper-panel");
    expect(root).toHaveClass("MuiPaper-root");
    expect(root).toHaveClass("weekly-receipt-panel");
    expect(root?.tagName).toBe("DIV");
    expect(root?.childElementCount).toBe(1);
    expect(root?.firstElementChild).toHaveClass("receipt-list-card-content");
  });

  it("surface=flatではPaperを使わず、上罫線とフラットな余白にする", () => {
    const { container } = renderWithProviders(
      <ReceiptListCard
        count={1}
        isLoading={false}
        receipts={receipts.slice(0, 1)}
        surface="flat"
      />,
    );

    const root = container.firstElementChild;
    expect(root).not.toBeNull();
    expect(root).not.toHaveClass("paper-panel");
    expect(root).not.toHaveClass("MuiPaper-root");
    expect(root).toHaveClass("weekly-receipt-panel");
    expect(
      findEmotionClassName(root!, "border-top:\\s*1px solid var\\(--color-border-subtle\\)"),
    ).toBeTruthy();
    const content = root!.firstElementChild;
    expect(content).toHaveClass("receipt-list-card-content");
    expect(findEmotionClassName(content!, "padding:\\s*var\\(--space-md\\) 0 0")).toBeTruthy();
  });
});
