import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { ReceiptGroupRow } from "./ReceiptGroupRow";

it("グループ合計も実行環境の数値ロケールに依存せず円表示する", () => {
  const original = Number.prototype.toLocaleString;
  const locale = vi.spyOn(Number.prototype, "toLocaleString").mockImplementation(function (
    this: number,
  ) {
    return original.call(this, "de-DE");
  });
  try {
    render(
      <ReceiptGroupRow
        group={{ id: "group-1", date: "2026-08-26", shopName: "店舗", amountYen: 1234, items: [] }}
      />,
    );
    expect(screen.getByText("1,234円")).toBeInTheDocument();
  } finally {
    locale.mockRestore();
  }
});

it("dateFormatを指定するとグループ見出しの日付に年を出し、指定しないときは「月/日」のまま", () => {
  const group = { id: "group-1", date: "2023-06-01", shopName: "店舗", amountYen: 1234, items: [] };
  const { container, unmount } = render(
    <ReceiptGroupRow dateFormat="yearMonthDay" group={group} />,
  );
  expect(container.querySelector(".receipt-row-date")).toHaveTextContent("2023/6/1");
  unmount();

  const plain = render(<ReceiptGroupRow group={group} />);
  expect(plain.container.querySelector(".receipt-row-date")).toHaveTextContent(/^6\/1$/);
});

it("weekSummaryPathを渡すとグループ見出しの日付が週次サマリーへのリンクになり、この週を見るボタンは出さない", () => {
  const item = {
    _id: "entry-1",
    date: "2026-08-02",
    type: "expense" as const,
    shopName: "対象の店",
    itemName: "牛乳",
    amountYen: 300,
    categoryId: "cat-food",
    categoryName: "食費",
    categoryColor: "#AAB7C4",
    recordType: "expenseEntry" as const,
  };
  render(
    <MemoryRouter>
      <ReceiptGroupRow
        dateFormat="yearMonthDay"
        group={{
          id: "group-1",
          date: "2026-08-02",
          shopName: "対象の店",
          amountYen: 800,
          items: [item, { ...item, _id: "entry-2", itemName: "パン", amountYen: 500 }],
        }}
        weekSummaryPath={(date) => `/weeks/for/${date}`}
      />
    </MemoryRouter>,
  );

  const header = screen.getByTestId("receipt-group").querySelector(".receipt-group-header");
  if (!(header instanceof HTMLElement)) throw new Error("グループ見出し行がありません");
  const dateLink = within(header).getByRole("link", {
    name: "対象の店（2026/8/2）が属する週のサマリーを見る",
  });
  expect(dateLink).toHaveAttribute("href", "/weeks/for/2026-08-02");
  expect(header.querySelector(".receipt-row-date")).toContainElement(dateLink);
  expect(within(header).queryByRole("button")).not.toBeInTheDocument();
  // 明細行には日付が無いので、週へのリンクは見出しの1つだけ
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(screen.queryByText("この週を見る")).not.toBeInTheDocument();
});
